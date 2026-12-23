/**
 * ============================================================================
 * Yogini Homes — Homestay Registration Google Apps Script Backend
 * Indian Yogini Association (https://yoginiindia.com/)
 * ============================================================================
 *
 * SETUP INSTRUCTIONS (5 MINUTES):
 *
 * 1. Create a Google Sheet named:
 *    "Yogini Homes Registrations (Private)"
 *    Keep sharing set to "Restricted".
 *
 * 2. Open Extensions -> Apps Script.
 *    Replace Code.gs with this entire file and save (Ctrl+S).
 *
 * 3. Configure the ADMIN_EMAIL and ADMIN_TOKEN below.
 *
 * 4. Click Deploy -> New deployment -> Web app:
 *    - Description: "Yogini Homes Registration Backend"
 *    - Execute as: "Me (your Google account)"
 *    - Who has access: "Anyone"
 *    Click Deploy, authorize Sheet, Drive & MailApp permissions, and copy the
 *    deployed Web App URL (https://script.google.com/macros/s/.../exec).
 *
 * 5. Paste the Web App URL into js/yogini-homes.js:
 *    window.YOGINI_HOMES_WEBHOOK_URL = 'YOUR_DEPLOYED_WEB_APP_URL';
 *
 * Features included:
 * - Saves every PDF form field (Items 1–11, Remarks, Signature, Date, Place)
 *   into a dedicated "Yogini Homes Registrations" sheet tab (append-only).
 * - Creates a private Google Drive folder per Registration ID and uploads
 *   ID Proof, Ownership Proof / Rental Agreement, Property Photos, Other Docs,
 *   and Signature PNG — placing clickable Drive links in the Sheet.
 * - Sends an automatic HTML confirmation email to the applicant (MailApp).
 * - Sends a notification email to the organizer/admin email.
 * - Provides token-protected Admin GET list & POST status-update endpoints
 *   for yogini-homes-admin.html.
 * ============================================================================
 */

var YH_CONFIG = {
  SHEET_NAME: 'Yogini Homes Registrations',
  DRIVE_ROOT_FOLDER: 'Yogini Homes Uploaded Documents',
  ADMIN_EMAIL: 'yoginilata68@gmail.com',
  // Change this secret token before deploying!
  ADMIN_TOKEN: 'CHANGE-ME-YOGINI-ADMIN-2027',
  ORG_NAME: 'Indian Yogini Association — Yogini Homes',
  SUPPORT_PHONES: '+91 94795 15766, +91 79993 39467'
};

var YH_HEADERS = [
  'Registration ID',
  'Submitted At (IST)',
  'Status',
  '1. Name of Person / Organization',
  '2. IYA RN / Organization RN',
  '3. Address',
  '3b. Pincode',
  '4. Contact Number',
  '5. Email ID',
  '6. Social Media Links',
  '7. Keywords (Areas of Work)',
  '8. Type of Involvement',
  '9. About Organization',
  '10. Why Joining Yogini Home Stay',
  '11a. ID Proof Attached',
  '11a. ID Proof Drive Link',
  '11b. Ownership Proof Attached',
  '11b. Ownership Proof Drive Link',
  '11c. Property Photos Attached',
  '11c. Property Photos Drive Links',
  '11d. Other Docs Specified',
  '11d. Other Docs Drive Link',
  'Remarks',
  'Signature Type',
  'Signature Value / Drive Link',
  'Form Date',
  'Place',
  'Declaration Consent',
  'Drive Folder URL',
  'Admin Notes'
];

function sanitizeCell(val) {
  if (val === null || val === undefined) return '';
  var s = String(val).trim();
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function getOrCreateSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(YH_CONFIG.SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(YH_CONFIG.SHEET_NAME);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(YH_HEADERS);
    sheet.getRange(1, 1, 1, YH_HEADERS.length)
      .setFontWeight('bold')
      .setBackground('#8C003D')
      .setFontColor('#FFFFFF');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function getOrCreateFolder(parent, name) {
  var iter = parent ? parent.getFoldersByName(name) : DriveApp.getFoldersByName(name);
  if (iter.hasNext()) return iter.next();
  return parent ? parent.createFolder(name) : DriveApp.createFolder(name);
}

function saveBase64File(folder, fileObj, fallbackName) {
  if (!fileObj || !fileObj.dataBase64) return '';
  var mime = fileObj.mimeType || 'application/octet-stream';
  var name = fileObj.name || fallbackName;
  var bytes = Utilities.base64Decode(fileObj.dataBase64);
  var blob = Utilities.newBlob(bytes, mime, name);
  var file = folder.createFile(blob);
  return file.getUrl();
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    return jsonOut({ status: 'error', message: 'Server busy. Please try again.' });
  }

  try {
    var payload = e && e.postData && e.postData.contents
      ? JSON.parse(e.postData.contents)
      : {};

    // Admin status update endpoint
    if (payload.action === 'updateStatus') {
      if (payload.token !== YH_CONFIG.ADMIN_TOKEN) {
        return jsonOut({ status: 'error', message: 'Unauthorized token.' });
      }
      var s = getOrCreateSheet();
      var values = s.getDataRange().getValues();
      for (var i = 1; i < values.length; i++) {
        if (String(values[i][0]) === String(payload.registrationId)) {
          s.getRange(i + 1, 3).setValue(sanitizeCell(payload.newStatus));
          if (payload.adminNotes !== undefined) {
            s.getRange(i + 1, 30).setValue(sanitizeCell(payload.adminNotes));
          }
          return jsonOut({ status: 'success', registrationId: payload.registrationId, newStatus: payload.newStatus });
        }
      }
      return jsonOut({ status: 'error', message: 'Registration ID not found.' });
    }

    // New Homestay Registration submission
    var sheet = getOrCreateSheet();
    var regId = payload.registrationId || ('YHOME-2027-' + Utilities.getUuid().substring(0, 6).toUpperCase());
    var submittedIst = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'dd MMM yyyy, hh:mm a');

    // Upload files to private Drive folder
    var rootFolder = getOrCreateFolder(null, YH_CONFIG.DRIVE_ROOT_FOLDER);
    var appFolder = getOrCreateFolder(rootFolder, regId + ' - ' + (payload.applicantName || 'Applicant').substring(0, 40));
    var files = payload.files || {};

    var idProofUrl = files.idProof ? saveBase64File(appFolder, files.idProof, 'ID-Proof') : '';
    var ownershipUrl = files.ownershipProof ? saveBase64File(appFolder, files.ownershipProof, 'Ownership-Proof') : '';
    var otherDocUrl = files.otherDoc ? saveBase64File(appFolder, files.otherDoc, 'Other-Document') : '';

    var photoUrls = [];
    if (Array.isArray(files.propertyPhotos)) {
      files.propertyPhotos.forEach(function (ph, idx) {
        var u = saveBase64File(appFolder, ph, 'Property-Photo-' + (idx + 1));
        if (u) photoUrls.push(u);
      });
    }

    var sigValue = payload.signatureText || '';
    if (payload.signatureType === 'drawn' && payload.signatureDataUrl) {
      var base64Sig = String(payload.signatureDataUrl).split(',')[1] || '';
      if (base64Sig) {
        sigValue = saveBase64File(appFolder, {
          name: regId + '-Signature.png',
          mimeType: 'image/png',
          dataBase64: base64Sig
        }, 'Signature.png');
      }
    }

    var docs = payload.documentsChecked || {};
    var row = [
      sanitizeCell(regId),
      sanitizeCell(submittedIst),
      'Pending Review',
      sanitizeCell(payload.applicantName),
      sanitizeCell(payload.registrationNumber),
      sanitizeCell(payload.address),
      sanitizeCell(payload.pincode),
      sanitizeCell(payload.contactNumber),
      sanitizeCell(payload.email),
      sanitizeCell(payload.socialMedia),
      sanitizeCell(payload.keywords),
      sanitizeCell(payload.involvementType),
      sanitizeCell(payload.aboutOrganization),
      sanitizeCell(payload.whyJoining),
      docs.idProof ? 'Yes' : 'No',
      idProofUrl,
      docs.ownershipProof ? 'Yes' : 'No',
      ownershipUrl,
      docs.propertyPhotos ? 'Yes' : 'No',
      photoUrls.join('\n'),
      sanitizeCell(docs.otherDoc ? (payload.otherDocSpecify || 'Yes') : 'No'),
      otherDocUrl,
      sanitizeCell(payload.remarks),
      sanitizeCell(payload.signatureType || 'typed'),
      sanitizeCell(sigValue),
      sanitizeCell(payload.formDate),
      sanitizeCell(payload.place),
      payload.declarationConsent ? 'AGREED' : 'NO',
      appFolder.getUrl(),
      ''
    ];

    sheet.appendRow(row);

    // Send confirmation email to applicant
    var emailSent = false;
    if (payload.email && String(payload.email).indexOf('@') > 0) {
      try {
        MailApp.sendEmail({
          to: payload.email,
          subject: 'Yogini Homes Registration Received — ' + regId,
          htmlBody:
            '<div style="font-family:Arial,sans-serif;max-width:620px;margin:0 auto;border:2px solid #D9A62E;border-radius:12px;overflow:hidden;">' +
              '<div style="background:#8C003D;color:#FFFFFF;padding:20px 24px;">' +
                '<h2 style="margin:0;color:#F7D47C;">Yogini Home Stay &amp; Collaboration</h2>' +
                '<p style="margin:4px 0 0;font-size:13px;">Indian Yogini Association</p>' +
              '</div>' +
              '<div style="padding:24px;color:#2D1D24;line-height:1.6;">' +
                '<p>Namaste <strong>' + escapeHtml(payload.applicantName) + '</strong>,</p>' +
                '<p>Thank you for submitting your homestay registration with <strong>Yogini Homes</strong>. Your application has been received and logged for review by our team.</p>' +
                '<div style="background:#FFF9ED;border:1px dashed #D9A62E;border-radius:8px;padding:12px 16px;margin:16px 0;">' +
                  '<strong>Registration ID:</strong> ' + escapeHtml(regId) + '<br/>' +
                  '<strong>Involvement Type:</strong> ' + escapeHtml(payload.involvementType) + '<br/>' +
                  '<strong>Location:</strong> ' + escapeHtml(payload.place) + ' (PIN: ' + escapeHtml(payload.pincode) + ')' +
                '</div>' +
                '<p>Our verification team will review your documents and contact you shortly.</p>' +
                '<p style="font-size:13px;color:#6B5560;">For assistance, contact: ' + YH_CONFIG.SUPPORT_PHONES + '</p>' +
                '<p style="margin-top:20px;">Warm regards,<br/><strong>' + YH_CONFIG.ORG_NAME + '</strong></p>' +
              '</div>' +
            '</div>'
        });
        emailSent = true;
      } catch (mailErr) {
        Logger.log('Applicant email error: ' + mailErr);
      }
    }

    // Notify admin email
    if (YH_CONFIG.ADMIN_EMAIL) {
      try {
        MailApp.sendEmail({
          to: YH_CONFIG.ADMIN_EMAIL,
          subject: '[New Yogini Home] ' + regId + ' — ' + (payload.applicantName || ''),
          body:
            'New Yogini Home Stay & Collaboration submission received.\n\n' +
            'Registration ID: ' + regId + '\n' +
            'Applicant: ' + (payload.applicantName || '') + '\n' +
            'Contact: ' + (payload.contactNumber || '') + ' | ' + (payload.email || '') + '\n' +
            'Involvement: ' + (payload.involvementType || '') + '\n' +
            'Place / Pincode: ' + (payload.place || '') + ' / ' + (payload.pincode || '') + '\n' +
            'Documents Folder: ' + appFolder.getUrl() + '\n'
        });
      } catch (adminErr) {
        Logger.log('Admin notification error: ' + adminErr);
      }
    }

    return jsonOut({
      status: 'success',
      registrationId: regId,
      emailSent: emailSent,
      folderUrl: appFolder.getUrl(),
      message: 'Homestay registration saved successfully.'
    });

  } catch (err) {
    return jsonOut({ status: 'error', message: err.toString() });
  } finally {
    lock.releaseLock();
  }
}

function doGet(e) {
  var params = (e && e.parameter) ? e.parameter : {};
  if (params.action === 'list') {
    if (params.token !== YH_CONFIG.ADMIN_TOKEN) {
      return jsonOut({ status: 'error', message: 'Unauthorized admin token.' });
    }
    var sheet = getOrCreateSheet();
    var data = sheet.getDataRange().getValues();
    var rows = [];
    for (var r = 1; r < data.length; r++) {
      var item = {};
      for (var c = 0; c < YH_HEADERS.length; c++) {
        item[YH_HEADERS[c]] = data[r][c];
      }
      rows.push(item);
    }
    return jsonOut({ status: 'success', count: rows.length, records: rows.reverse() });
  }
  return ContentService.createTextOutput('Yogini Homes Registration Backend is Active.');
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
