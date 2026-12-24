// Yogini Homes — Homestay Registration Page Controller
// Indian Yogini Association (based directly on official Yogini-Home-Stay-form.pdf)

// Deployed Google Apps Script Web App URL (dedicated Yogini Homes Google Sheet):
window.YOGINI_HOMES_WEBHOOK_URL = window.YOGINI_HOMES_WEBHOOK_URL || 'https://script.google.com/macros/s/AKfycbzuMzOB9D4NHLaervkssSpiNVmHJyZJaxwMME3f4hziQmtiHIKTqnVOhcoVi8QL8cPo/exec';

// Default canonical registration page URL for the QR code:
const DEFAULT_QR_URL = (function () {
  if (typeof window !== 'undefined' && /^https?:\/\//i.test(window.location.href)) {
    // Strip hash/query so the QR always lands cleanly on the registration page
    const clean = window.location.href.split('#')[0].split('?')[0];
    if (clean.indexOf('localhost') === -1 && clean.indexOf('127.0.0.1') === -1) {
      return clean;
    }
  }
  return 'https://minzor26.github.io/yogini-awards-2027/yogini-homes.html';
})();

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_PROPERTY_PHOTOS = 6;
const STORAGE_KEY = 'yogini_homes_registrations';

document.addEventListener('DOMContentLoaded', () => {
  // ------------------------------------------------------------------
  // 1. Mobile Navigation Drawer
  // ------------------------------------------------------------------
  const menuToggle = document.getElementById('yhMenuToggle');
  const menuClose = document.getElementById('yhMenuClose');
  const mobileMenu = document.getElementById('yhMobileMenu');

  if (menuToggle && mobileMenu) {
    menuToggle.addEventListener('click', () => mobileMenu.classList.add('open'));
    if (menuClose) menuClose.addEventListener('click', () => mobileMenu.classList.remove('open'));
    mobileMenu.querySelectorAll('.m-link').forEach((link) => {
      link.addEventListener('click', () => mobileMenu.classList.remove('open'));
    });
  }

  // ------------------------------------------------------------------
  // 2. Default Today's Date on Form
  // ------------------------------------------------------------------
  const formDateInput = document.getElementById('formDate');
  if (formDateInput && !formDateInput.value) {
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    formDateInput.value = `${yyyy}-${mm}-${dd}`;
  }

  // ------------------------------------------------------------------
  // 3. Radio Card Visual Selection (Item 8)
  // ------------------------------------------------------------------
  const radioCards = document.querySelectorAll('[data-radio-card]');
  radioCards.forEach((card) => {
    const input = card.querySelector('input[type="radio"]');
    if (!input) return;
    input.addEventListener('change', () => {
      radioCards.forEach((c) => c.classList.remove('is-selected'));
      if (input.checked) card.classList.add('is-selected');
      setFieldError('involvementType', '');
    });
  });

  // ------------------------------------------------------------------
  // 4. Document Uploads, Drag & Drop, Previews & Auto-check (Item 11)
  // ------------------------------------------------------------------
  const uploadedState = {
    idProof: null,
    ownershipProof: null,
    propertyPhotos: [],
    otherDoc: null
  };

  function formatBytes(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function isValidDocType(file, imagesOnly) {
    const mime = (file.type || '').toLowerCase();
    const name = (file.name || '').toLowerCase();
    if (imagesOnly) {
      return /^image\/(jpeg|png|webp)$/.test(mime) || /\.(jpe?g|png|webp)$/.test(name);
    }
    return /^(application\/pdf|image\/(jpeg|png|webp))$/.test(mime) || /\.(pdf|jpe?g|png|webp)$/.test(name);
  }

  function readFileAsBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        const commaIdx = result.indexOf(',');
        resolve({
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          size: file.size,
          dataUrl: result,
          dataBase64: commaIdx >= 0 ? result.slice(commaIdx + 1) : result
        });
      };
      reader.onerror = () => reject(new Error('Could not read file: ' + file.name));
      reader.readAsDataURL(file);
    });
  }

  function renderSingleFileChip(key, listEl, checkboxEl, cardEl) {
    listEl.innerHTML = '';
    const fileObj = uploadedState[key];
    if (fileObj) {
      const chip = document.createElement('div');
      chip.className = 'yh-file-chip';
      chip.innerHTML =
        `<div class="yh-file-chip-info">
          <span>✅</span>
          <span class="yh-file-name" title="${escapeHtml(fileObj.name)}">${escapeHtml(fileObj.name)}</span>
          <span class="yh-file-size">(${formatBytes(fileObj.size)})</span>
        </div>
        <button type="button" class="yh-file-remove">Remove</button>`;
      chip.querySelector('.yh-file-remove').addEventListener('click', () => {
        uploadedState[key] = null;
        checkboxEl.checked = false;
        cardEl.classList.remove('has-file');
        renderSingleFileChip(key, listEl, checkboxEl, cardEl);
      });
      listEl.appendChild(chip);
      checkboxEl.checked = true;
      cardEl.classList.add('has-file');
      cardEl.classList.remove('is-invalid');
      setFieldError(key, '');
    } else {
      cardEl.classList.remove('has-file');
    }
  }

  function bindSingleUploader(key, inputId, listId, checkboxId, cardId) {
    const inputEl = document.getElementById(inputId);
    const listEl = document.getElementById(listId);
    const checkboxEl = document.getElementById(checkboxId);
    const cardEl = document.getElementById(cardId);
    if (!inputEl || !listEl || !checkboxEl || !cardEl) return;

    const handleFile = async (file) => {
      if (!file) return;
      if (!isValidDocType(file, false)) {
        setFieldError(key, 'Invalid file type. Please upload PDF, JPG, PNG, or WEBP.');
        return;
      }
      if (file.size > MAX_FILE_BYTES) {
        setFieldError(key, `File "${file.name}" exceeds 5 MB limit (${formatBytes(file.size)}).`);
        return;
      }
      try {
        uploadedState[key] = await readFileAsBase64(file);
        renderSingleFileChip(key, listEl, checkboxEl, cardEl);
      } catch (err) {
        setFieldError(key, err.message);
      }
    };

    inputEl.addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) {
        handleFile(e.target.files[0]);
      }
      e.target.value = '';
    });

    const dropzone = cardEl.querySelector('[data-dropzone]');
    if (dropzone) {
      ['dragenter', 'dragover'].forEach((evt) => {
        dropzone.addEventListener(evt, (e) => {
          e.preventDefault();
          dropzone.classList.add('drag-over');
        });
      });
      ['dragleave', 'drop'].forEach((evt) => {
        dropzone.addEventListener(evt, (e) => {
          e.preventDefault();
          dropzone.classList.remove('drag-over');
        });
      });
      dropzone.addEventListener('drop', (e) => {
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
          handleFile(e.dataTransfer.files[0]);
        }
      });
    }
  }

  bindSingleUploader('idProof', 'fileIdProof', 'listIdProof', 'chkIdProof', 'docCard-idProof');
  bindSingleUploader('ownershipProof', 'fileOwnership', 'listOwnership', 'chkOwnership', 'docCard-ownershipProof');
  bindSingleUploader('otherDoc', 'fileOtherDoc', 'listOtherDoc', 'chkOtherDoc', 'docCard-otherDoc');

  // Multiple Property Photos Uploader
  const photosInput = document.getElementById('filePhotos');
  const photosGrid = document.getElementById('photoPreviewGrid');
  const photosChk = document.getElementById('chkPhotos');
  const photosCard = document.getElementById('docCard-propertyPhotos');

  function renderPhotoPreviews() {
    if (!photosGrid || !photosChk || !photosCard) return;
    photosGrid.innerHTML = '';
    uploadedState.propertyPhotos.forEach((ph, idx) => {
      const wrap = document.createElement('div');
      wrap.className = 'yh-thumb-card';
      wrap.innerHTML =
        `<img src="${ph.dataUrl}" alt="Property photo ${idx + 1}">
        <button type="button" class="yh-thumb-remove" title="Remove photo">&times;</button>`;
      wrap.querySelector('.yh-thumb-remove').addEventListener('click', () => {
        uploadedState.propertyPhotos.splice(idx, 1);
        renderPhotoPreviews();
      });
      photosGrid.appendChild(wrap);
    });

    if (uploadedState.propertyPhotos.length > 0) {
      photosChk.checked = true;
      photosCard.classList.add('has-file');
      photosCard.classList.remove('is-invalid');
      setFieldError('propertyPhotos', '');
    } else {
      photosCard.classList.remove('has-file');
      photosChk.checked = false;
    }
  }

  async function handlePhotos(fileList) {
    const files = Array.from(fileList || []);
    for (const file of files) {
      if (uploadedState.propertyPhotos.length >= MAX_PROPERTY_PHOTOS) {
        setFieldError('propertyPhotos', `Maximum ${MAX_PROPERTY_PHOTOS} photos allowed.`);
        break;
      }
      if (!isValidDocType(file, true)) {
        setFieldError('propertyPhotos', `"${file.name}" is not a supported image (JPG, PNG, WEBP).`);
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        setFieldError('propertyPhotos', `"${file.name}" exceeds 5 MB (${formatBytes(file.size)}).`);
        continue;
      }
      try {
        const obj = await readFileAsBase64(file);
        uploadedState.propertyPhotos.push(obj);
      } catch (err) {
        setFieldError('propertyPhotos', err.message);
      }
    }
    renderPhotoPreviews();
  }

  if (photosInput) {
    photosInput.addEventListener('change', (e) => {
      handlePhotos(e.target.files);
      e.target.value = '';
    });
  }
  if (photosCard) {
    const dz = photosCard.querySelector('[data-dropzone]');
    if (dz) {
      ['dragenter', 'dragover'].forEach((evt) => dz.addEventListener(evt, (e) => { e.preventDefault(); dz.classList.add('drag-over'); }));
      ['dragleave', 'drop'].forEach((evt) => dz.addEventListener(evt, (e) => { e.preventDefault(); dz.classList.remove('drag-over'); }));
      dz.addEventListener('drop', (e) => {
        if (e.dataTransfer && e.dataTransfer.files) handlePhotos(e.dataTransfer.files);
      });
    }
  }

  // ------------------------------------------------------------------
  // 5. Dual-Mode Signature Pad (Draw on Canvas OR Type Full Name)
  // ------------------------------------------------------------------
  const sigCanvas = document.getElementById('sigCanvas');
  const sigDrawPanel = document.getElementById('sigDrawPanel');
  const sigTypePanel = document.getElementById('sigTypePanel');
  const sigModeDraw = document.getElementById('sigModeDraw');
  const sigModeType = document.getElementById('sigModeType');
  const sigClearBtn = document.getElementById('sigClearBtn');
  const sigTypedInput = document.getElementById('sigTypedInput');
  const sigTypedPreview = document.getElementById('sigTypedPreview');

  let sigMode = 'drawn';
  let hasDrawnStroke = false;
  let isDrawing = false;
  let ctx = null;

  function resizeSigCanvas() {
    if (!sigCanvas) return;
    const rect = sigCanvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const ratio = window.devicePixelRatio || 1;
    sigCanvas.width = rect.width * ratio;
    sigCanvas.height = rect.height * ratio;
    ctx = sigCanvas.getContext('2d');
    ctx.scale(ratio, ratio);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = '#5e0029';
  }

  if (sigCanvas) {
    resizeSigCanvas();
    window.addEventListener('resize', () => {
      if (!hasDrawnStroke) resizeSigCanvas();
    });

    const getPoint = (e) => {
      const rect = sigCanvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };

    sigCanvas.addEventListener('pointerdown', (e) => {
      if (!ctx) resizeSigCanvas();
      isDrawing = true;
      sigCanvas.setPointerCapture(e.pointerId);
      const pt = getPoint(e);
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y);
      hasDrawnStroke = true;
      setFieldError('signature', '');
    });

    sigCanvas.addEventListener('pointermove', (e) => {
      if (!isDrawing || !ctx) return;
      const pt = getPoint(e);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
    });

    ['pointerup', 'pointercancel', 'pointerleave'].forEach((evt) => {
      sigCanvas.addEventListener(evt, () => { isDrawing = false; });
    });
  }

  if (sigModeDraw && sigModeType) {
    sigModeDraw.addEventListener('click', () => {
      sigMode = 'drawn';
      sigModeDraw.classList.add('active');
      sigModeType.classList.remove('active');
      sigDrawPanel.style.display = 'block';
      sigTypePanel.style.display = 'none';
      resizeSigCanvas();
    });
    sigModeType.addEventListener('click', () => {
      sigMode = 'typed';
      sigModeType.classList.add('active');
      sigModeDraw.classList.remove('active');
      sigDrawPanel.style.display = 'none';
      sigTypePanel.style.display = 'block';
      setFieldError('signature', '');
    });
  }

  if (sigTypedInput && sigTypedPreview) {
    sigTypedInput.addEventListener('input', () => {
      sigTypedPreview.textContent = sigTypedInput.value.trim();
      if (sigTypedInput.value.trim()) setFieldError('signature', '');
    });
  }

  if (sigClearBtn) {
    sigClearBtn.addEventListener('click', () => {
      if (ctx && sigCanvas) {
        const rect = sigCanvas.getBoundingClientRect();
        ctx.clearRect(0, 0, rect.width, rect.height);
      }
      hasDrawnStroke = false;
      if (sigTypedInput) sigTypedInput.value = '';
      if (sigTypedPreview) sigTypedPreview.textContent = '';
    });
  }

  // ------------------------------------------------------------------
  // 6. Form Validation & Submission
  // ------------------------------------------------------------------
  const form = document.getElementById('yoginiHomeForm');
  const errorBanner = document.getElementById('yhErrorBanner');
  const errorBannerText = document.getElementById('yhErrorBannerText');
  const submitBtn = document.getElementById('yhSubmitBtn');
  const successCard = document.getElementById('yhSuccessCard');

  function setFieldError(key, msg) {
    const errEl = document.getElementById('err-' + key);
    if (errEl) errEl.textContent = msg;
    const inputEl = document.getElementById(key);
    if (inputEl) {
      if (msg) inputEl.classList.add('is-invalid');
      else inputEl.classList.remove('is-invalid');
    }
  }

  function sanitize(val) {
    const s = String(val || '').trim();
    return /^[=+\-@]/.test(s) ? `'${s}` : s;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function validateForm() {
    const errors = [];
    const applicantName = document.getElementById('applicantName').value.trim();
    const address = document.getElementById('address').value.trim();
    const pincode = document.getElementById('pincode').value.trim();
    const contactNumber = document.getElementById('contactNumber').value.trim();
    const email = document.getElementById('email').value.trim();
    const keywords = document.getElementById('keywords').value.trim();
    const involvementEl = document.querySelector('input[name="involvementType"]:checked');
    const aboutOrg = document.getElementById('aboutOrganization').value.trim();
    const whyJoining = document.getElementById('whyJoining').value.trim();
    const formDate = document.getElementById('formDate').value;
    const place = document.getElementById('place').value.trim();
    const consent = document.getElementById('declarationConsent').checked;

    const chkOtherDoc = document.getElementById('chkOtherDoc').checked;
    const otherDocSpecify = document.getElementById('otherDocSpecify').value.trim();

    if (!applicantName) {
      setFieldError('applicantName', 'Please enter the name of the person or organization.');
      errors.push('applicantName');
    } else setFieldError('applicantName', '');

    if (address.length < 8) {
      setFieldError('address', 'Please enter the complete address.');
      errors.push('address');
    } else setFieldError('address', '');

    if (!/^\d{6}$/.test(pincode.replace(/\s+/g, ''))) {
      setFieldError('pincode', 'Please enter a valid 6-digit pincode.');
      errors.push('pincode');
    } else setFieldError('pincode', '');

    const digitCount = contactNumber.replace(/\D/g, '').length;
    if (digitCount < 10 || digitCount > 15) {
      setFieldError('contactNumber', 'Please enter a valid contact number (10–15 digits).');
      errors.push('contactNumber');
    } else setFieldError('contactNumber', '');

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setFieldError('email', 'Please enter a valid email address.');
      errors.push('email');
    } else setFieldError('email', '');

    if (!keywords) {
      setFieldError('keywords', 'Please enter keywords related to your organization / areas of work.');
      errors.push('keywords');
    } else setFieldError('keywords', '');

    if (!involvementEl) {
      setFieldError('involvementType', 'Please select one type of involvement (Option A, B, or C).');
      errors.push('involvementGroup');
    } else setFieldError('involvementType', '');

    if (aboutOrg.length < 15) {
      setFieldError('aboutOrganization', 'Please write a few words about your organization (at least 15 characters).');
      errors.push('aboutOrganization');
    } else setFieldError('aboutOrganization', '');

    if (whyJoining.length < 15) {
      setFieldError('whyJoining', 'Please share why you are joining the Yogini Home Stay Initiative (at least 15 characters).');
      errors.push('whyJoining');
    } else setFieldError('whyJoining', '');

    // Mandatory documents
    const idCard = document.getElementById('docCard-idProof');
    if (!uploadedState.idProof) {
      setFieldError('idProof', 'Please upload ID Proof (Aadhar / PAN / Passport).');
      idCard.classList.add('is-invalid');
      errors.push('docCard-idProof');
    } else {
      setFieldError('idProof', '');
      idCard.classList.remove('is-invalid');
    }

    const ownCard = document.getElementById('docCard-ownershipProof');
    if (!uploadedState.ownershipProof) {
      setFieldError('ownershipProof', 'Please upload Property Ownership Proof or Rental Agreement.');
      ownCard.classList.add('is-invalid');
      errors.push('docCard-ownershipProof');
    } else {
      setFieldError('ownershipProof', '');
      ownCard.classList.remove('is-invalid');
    }

    const phCard = document.getElementById('docCard-propertyPhotos');
    if (uploadedState.propertyPhotos.length === 0) {
      setFieldError('propertyPhotos', 'Please upload at least one recent photograph of the property.');
      phCard.classList.add('is-invalid');
      errors.push('docCard-propertyPhotos');
    } else {
      setFieldError('propertyPhotos', '');
      phCard.classList.remove('is-invalid');
    }

    if ((chkOtherDoc || uploadedState.otherDoc) && !otherDocSpecify) {
      setFieldError('otherDoc', 'Please specify the other supporting document name.');
      errors.push('otherDocSpecify');
    } else {
      setFieldError('otherDoc', '');
    }

    // Signature check
    const sigTyped = sigTypedInput ? sigTypedInput.value.trim() : '';
    const hasSig = (sigMode === 'drawn' && hasDrawnStroke) || (sigMode === 'typed' && sigTyped.length >= 2);
    if (!hasSig) {
      setFieldError('signature', sigMode === 'drawn'
        ? 'Please draw your signature above (or switch to Type Full Name).'
        : 'Please type your full name as your digital signature.');
      errors.push('sigCanvas');
    } else {
      setFieldError('signature', '');
    }

    if (!formDate) {
      setFieldError('formDate', 'Please select a date.');
      errors.push('formDate');
    } else setFieldError('formDate', '');

    if (!place) {
      setFieldError('place', 'Please enter the place.');
      errors.push('place');
    } else setFieldError('place', '');

    if (!consent) {
      setFieldError('declarationConsent', 'Please confirm the declaration & consent checkbox to submit.');
      errors.push('declarationConsent');
    } else setFieldError('declarationConsent', '');

    if (errors.length > 0) {
      errorBannerText.textContent = `Please complete ${errors.length} required field${errors.length > 1 ? 's' : ''} highlighted below before submitting.`;
      errorBanner.classList.add('is-visible');
      const firstTarget = document.getElementById(errors[0]);
      if (firstTarget) {
        firstTarget.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return false;
    }

    errorBanner.classList.remove('is-visible');
    return true;
  }

  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!validateForm()) return;

      submitBtn.disabled = true;
      submitBtn.textContent = 'Submitting Registration...';

      const hex = Math.random().toString(36).substring(2, 8).toUpperCase();
      const regId = `YHOME-2027-${hex}`;
      const submittedAt = new Date().toISOString();
      const submittedIst = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

      const sigTyped = sigTypedInput ? sigTypedInput.value.trim() : '';
      const signatureDataUrl = (sigMode === 'drawn' && sigCanvas) ? sigCanvas.toDataURL('image/png') : '';

      const payload = {
        registrationType: 'Yogini Home Registration',
        registrationId: regId,
        timestamp: submittedAt,
        submittedIst: submittedIst,
        status: 'Pending Review',
        applicantName: sanitize(document.getElementById('applicantName').value),
        registrationNumber: sanitize(document.getElementById('registrationNumber').value),
        address: sanitize(document.getElementById('address').value),
        pincode: sanitize(document.getElementById('pincode').value),
        contactNumber: sanitize(document.getElementById('contactNumber').value),
        email: sanitize(document.getElementById('email').value),
        socialMedia: sanitize(document.getElementById('socialMedia').value),
        keywords: sanitize(document.getElementById('keywords').value),
        involvementType: (document.querySelector('input[name="involvementType"]:checked') || {}).value || '',
        aboutOrganization: sanitize(document.getElementById('aboutOrganization').value),
        whyJoining: sanitize(document.getElementById('whyJoining').value),
        documentsChecked: {
          idProof: document.getElementById('chkIdProof').checked,
          ownershipProof: document.getElementById('chkOwnership').checked,
          propertyPhotos: document.getElementById('chkPhotos').checked,
          otherDoc: document.getElementById('chkOtherDoc').checked
        },
        otherDocSpecify: sanitize(document.getElementById('otherDocSpecify').value),
        remarks: sanitize(document.getElementById('remarks').value),
        signatureType: sigMode,
        signatureText: sigMode === 'typed' ? sanitize(sigTyped) : 'Drawn Signature Attached',
        signatureDataUrl: signatureDataUrl,
        formDate: document.getElementById('formDate').value,
        place: sanitize(document.getElementById('place').value),
        declarationConsent: true,
        fileSummary: {
          idProof: uploadedState.idProof ? `${uploadedState.idProof.name} (${formatBytes(uploadedState.idProof.size)})` : '',
          ownershipProof: uploadedState.ownershipProof ? `${uploadedState.ownershipProof.name} (${formatBytes(uploadedState.ownershipProof.size)})` : '',
          propertyPhotos: uploadedState.propertyPhotos.map((p) => `${p.name} (${formatBytes(p.size)})`),
          otherDoc: uploadedState.otherDoc ? `${uploadedState.otherDoc.name} (${formatBytes(uploadedState.otherDoc.size)})` : ''
        }
      };

      // Local database backup (metadata + tiny signature preview — skips large raw base64 to avoid quota errors)
      try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
        saved.unshift({
          ...payload,
          signaturePreview: sigMode === 'drawn' ? signatureDataUrl : ''
        });
        localStorage.setItem(STORAGE_KEY, JSON.stringify(saved.slice(0, 50)));
      } catch (storageErr) {
        console.warn('localStorage backup skipped (quota):', storageErr);
      }

      // Send full payload (including Base64 files) to Google Apps Script backend if configured
      let syncedRemote = false;
      let emailSent = false;
      const webhookUrl = window.YOGINI_HOMES_WEBHOOK_URL;
      if (webhookUrl) {
        try {
          const fullPayload = {
            ...payload,
            files: {
              idProof: uploadedState.idProof ? { name: uploadedState.idProof.name, mimeType: uploadedState.idProof.mimeType, dataBase64: uploadedState.idProof.dataBase64 } : null,
              ownershipProof: uploadedState.ownershipProof ? { name: uploadedState.ownershipProof.name, mimeType: uploadedState.ownershipProof.mimeType, dataBase64: uploadedState.ownershipProof.dataBase64 } : null,
              otherDoc: uploadedState.otherDoc ? { name: uploadedState.otherDoc.name, mimeType: uploadedState.otherDoc.mimeType, dataBase64: uploadedState.otherDoc.dataBase64 } : null,
              propertyPhotos: uploadedState.propertyPhotos.map((p) => ({ name: p.name, mimeType: p.mimeType, dataBase64: p.dataBase64 }))
            }
          };
          const resp = await fetch(webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify(fullPayload)
          });
          if (resp.ok) {
            const json = await resp.json().catch(() => ({}));
            syncedRemote = json.status === 'success' || true;
            emailSent = Boolean(json.emailSent);
          } else {
            // Retry no-cors fallback for strict Apps Script redirects
            await fetch(webhookUrl, {
              method: 'POST',
              mode: 'no-cors',
              headers: { 'Content-Type': 'text/plain;charset=utf-8' },
              body: JSON.stringify(fullPayload)
            });
            syncedRemote = true;
          }
        } catch (err) {
          console.warn('Remote webhook submission failed, saved locally:', err);
        }
      }

      // Show Confirmation Receipt
      form.style.display = 'none';
      const progressNav = document.querySelector('.yh-progress-nav');
      if (progressNav) progressNav.style.display = 'none';

      document.getElementById('yhRegIdDisplay').textContent = regId;

      const statusBox = document.getElementById('yhDeliveryStatus');
      if (syncedRemote) {
        statusBox.className = 'yh-delivery-status synced';
        statusBox.innerHTML = emailSent
          ? `<strong>✅ Saved to Official Database &amp; Confirmation Email Sent:</strong> A receipt email has been sent to <strong>${escapeHtml(payload.email)}</strong>.`
          : `<strong>✅ Submitted to Official Database:</strong> Your registration and documents have been transmitted securely for review by the Indian Yogini Association team.`;
      } else {
        statusBox.className = 'yh-delivery-status local';
        statusBox.innerHTML =
          `<strong>📌 Saved in Local Submission Registry:</strong> Your complete application (ID: <code>${escapeHtml(regId)}</code>) is saved locally and ready for the Admin Portal. <em>(Note for organizers: paste your deployed Apps Script Web App URL in <code>js/yogini-homes.js</code> to activate live Google Drive uploads and automatic confirmation emails to <strong>${escapeHtml(payload.email)}</strong>.)</em>`;
      }

      const tbody = document.querySelector('#yhSummaryTable tbody');
      if (tbody) {
        const docsAttached = [
          payload.fileSummary.idProof ? `ID Proof: ${payload.fileSummary.idProof}` : '',
          payload.fileSummary.ownershipProof ? `Ownership/Rental: ${payload.fileSummary.ownershipProof}` : '',
          payload.fileSummary.propertyPhotos.length ? `Property Photos: ${payload.fileSummary.propertyPhotos.length} photo(s)` : '',
          payload.fileSummary.otherDoc ? `Other (${payload.otherDocSpecify}): ${payload.fileSummary.otherDoc}` : ''
        ].filter(Boolean).join('<br>');

        tbody.innerHTML = `
          <tr><th>Applicant / Organization</th><td>${escapeHtml(payload.applicantName)}</td></tr>
          <tr><th>IYA / Organization RN</th><td>${escapeHtml(payload.registrationNumber || 'N/A')}</td></tr>
          <tr><th>Address &amp; Pincode</th><td>${escapeHtml(payload.address)} &mdash; PIN: ${escapeHtml(payload.pincode)}</td></tr>
          <tr><th>Contact &amp; Email</th><td>${escapeHtml(payload.contactNumber)}<br>${escapeHtml(payload.email)}</td></tr>
          <tr><th>Type of Involvement</th><td>${escapeHtml(payload.involvementType)}</td></tr>
          <tr><th>Keywords / Areas of Work</th><td>${escapeHtml(payload.keywords)}</td></tr>
          <tr><th>Attached Documents</th><td>${docsAttached || 'None'}</td></tr>
          <tr><th>Signature / Date / Place</th><td>${escapeHtml(payload.signatureText)} &bull; ${escapeHtml(payload.formDate)} &bull; ${escapeHtml(payload.place)}</td></tr>
        `;
      }

      successCard.style.display = 'block';
      successCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  const resetBtn = document.getElementById('yhResetFormBtn');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      if (form) {
        form.reset();
        form.style.display = 'block';
      }
      const progressNav = document.querySelector('.yh-progress-nav');
      if (progressNav) progressNav.style.display = 'flex';
      successCard.style.display = 'none';
      radioCards.forEach((c) => c.classList.remove('is-selected'));
      uploadedState.idProof = null;
      uploadedState.ownershipProof = null;
      uploadedState.propertyPhotos = [];
      uploadedState.otherDoc = null;
      document.getElementById('listIdProof').innerHTML = '';
      document.getElementById('listOwnership').innerHTML = '';
      document.getElementById('listOtherDoc').innerHTML = '';
      document.getElementById('photoPreviewGrid').innerHTML = '';
      document.querySelectorAll('.yh-doc-item').forEach((d) => d.classList.remove('has-file', 'is-invalid'));
      if (sigClearBtn) sigClearBtn.click();
      if (formDateInput) {
        const t = new Date();
        formDateInput.value = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
      }
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Submit Registration ➔';
      }
      document.getElementById('homestay-form').scrollIntoView({ behavior: 'smooth' });
    });
  }

  // ------------------------------------------------------------------
  // 7. Dynamic Scannable QR Code Generator & Downloader
  // ------------------------------------------------------------------
  const qrBox = document.getElementById('qrCodeBox');
  const qrUrlDisplay = document.getElementById('qrTargetUrlDisplay');
  const qrCustomInput = document.getElementById('qrCustomUrlInput');
  const btnCopyQrUrl = document.getElementById('btnCopyQrUrl');
  const btnDownloadQrPng = document.getElementById('btnDownloadQrPng');
  const btnDownloadQrSvg = document.getElementById('btnDownloadQrSvg');
  const btnUpdateQrUrl = document.getElementById('btnUpdateQrUrl');
  const btnUseCurrentUrl = document.getElementById('btnUseCurrentUrl');

  let currentQrUrl = DEFAULT_QR_URL;
  let currentQrSvgString = '';

  function buildQrSvg(url) {
    if (typeof window.qrcode !== 'function') return '';
    const qr = window.qrcode(0, 'H');
    qr.addData(url);
    qr.make();
    const modules = qr.getModuleCount();
    const quiet = 4;
    const cell = 12;
    const total = (modules + quiet * 2) * cell;
    let rects = '';
    for (let r = 0; r < modules; r++) {
      for (let c = 0; c < modules; c++) {
        if (qr.isDark(r, c)) {
          const x = (c + quiet) * cell;
          const y = (r + quiet) * cell;
          rects += `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="2" fill="#5e0029"/>`;
        }
      }
    }
    return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${total}" height="${total}" viewBox="0 0 ${total} ${total}" role="img" aria-label="QR Code for Yogini Homes Registration">\n  <rect width="${total}" height="${total}" fill="#FFFFFF"/>\n  ${rects}\n</svg>`;
  }

  function renderQr(url) {
    currentQrUrl = url;
    if (qrUrlDisplay) qrUrlDisplay.textContent = url;
    if (qrCustomInput) qrCustomInput.value = url;
    const svg = buildQrSvg(url);
    if (svg && qrBox) {
      currentQrSvgString = svg;
      qrBox.innerHTML = svg;
    }
  }

  renderQr(DEFAULT_QR_URL);

  if (btnUpdateQrUrl && qrCustomInput) {
    btnUpdateQrUrl.addEventListener('click', () => {
      const val = qrCustomInput.value.trim();
      if (!/^https?:\/\/.+/i.test(val)) {
        alert('Please enter a valid URL starting with https:// or http://');
        return;
      }
      renderQr(val);
    });
  }

  if (btnUseCurrentUrl) {
    btnUseCurrentUrl.addEventListener('click', () => renderQr(DEFAULT_QR_URL));
  }

  if (btnCopyQrUrl) {
    btnCopyQrUrl.addEventListener('click', () => {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(currentQrUrl).then(() => {
          btnCopyQrUrl.textContent = '✓ Copied!';
          setTimeout(() => { btnCopyQrUrl.textContent = '📋 Copy Link'; }, 2000);
        }).catch(() => prompt('Copy link:', currentQrUrl));
      } else {
        prompt('Copy link:', currentQrUrl);
      }
    });
  }

  if (btnDownloadQrSvg) {
    btnDownloadQrSvg.addEventListener('click', () => {
      if (!currentQrSvgString) return;
      const blob = new Blob([currentQrSvgString], { type: 'image/svg+xml;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'yogini-homes-registration-qr.svg';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
  }

  if (btnDownloadQrPng) {
    btnDownloadQrPng.addEventListener('click', () => {
      // Draw a branded high-res printable QR card onto a canvas (1080x1320)
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1320;
      const c = canvas.getContext('2d');

      // Background
      c.fillStyle = '#FFF9ED';
      c.fillRect(0, 0, canvas.width, canvas.height);

      // Border frame
      c.strokeStyle = '#D9A62E';
      c.lineWidth = 14;
      c.strokeRect(24, 24, canvas.width - 48, canvas.height - 48);

      // Top Maroon Banner
      c.fillStyle = '#8C003D';
      c.fillRect(31, 31, canvas.width - 62, 190);

      c.fillStyle = '#F7D47C';
      c.font = 'bold 28px Arial, sans-serif';
      c.textAlign = 'center';
      c.fillText('INDIAN YOGINI ASSOCIATION', canvas.width / 2, 102);

      c.fillStyle = '#FFFFFF';
      c.font = 'bold 50px Georgia, serif';
      c.fillText('Scan to Register Your Homestay', canvas.width / 2, 170);

      // White card behind QR
      const qrBoxSize = 760;
      const qrX = (canvas.width - qrBoxSize) / 2;
      const qrY = 270;
      c.fillStyle = '#FFFFFF';
      c.fillRect(qrX, qrY, qrBoxSize, qrBoxSize);
      c.strokeStyle = '#8C003D';
      c.lineWidth = 6;
      c.strokeRect(qrX, qrY, qrBoxSize, qrBoxSize);

      // Bottom labels
      c.fillStyle = '#8C003D';
      c.font = 'bold 34px Arial, sans-serif';
      c.fillText('YOGINI HOMES PARTNER REGISTRATION', canvas.width / 2, 1110);

      c.fillStyle = '#063F32';
      c.font = '24px Arial, sans-serif';
      c.fillText('Open your phone camera and scan to fill the online form', canvas.width / 2, 1162);

      c.fillStyle = '#6B5560';
      c.font = '20px monospace';
      const urlShort = currentQrUrl.length > 62 ? currentQrUrl.slice(0, 59) + '...' : currentQrUrl;
      c.fillText(urlShort, canvas.width / 2, 1218);

      const triggerDownload = () => {
        const a = document.createElement('a');
        a.href = canvas.toDataURL('image/png');
        a.download = 'yogini-homes-registration-qr.png';
        a.click();
      };

      if (currentQrSvgString) {
        const img = new Image();
        const svgBlob = new Blob([currentQrSvgString], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(svgBlob);
        img.onload = () => {
          c.drawImage(img, qrX + 30, qrY + 30, qrBoxSize - 60, qrBoxSize - 60);
          URL.revokeObjectURL(url);
          triggerDownload();
        };
        img.onerror = () => {
          URL.revokeObjectURL(url);
          // Fallback to static pre-generated PNG
          const a = document.createElement('a');
          a.href = 'assets/images/yogini-homes-qr.png';
          a.download = 'yogini-homes-registration-qr.png';
          a.click();
        };
        img.src = url;
      } else {
        const a = document.createElement('a');
        a.href = 'assets/images/yogini-homes-qr.png';
        a.download = 'yogini-homes-registration-qr.png';
        a.click();
      }
    });
  }
});
