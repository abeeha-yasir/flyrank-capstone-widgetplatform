/*
 * FlyRank Capstone — Embeddable Widget Bundle (v1)
 * This is the single script a customer pastes onto their site:
 *   <script src="https://your-domain.com/widget.js?id=WIDGET_ID"></script>
 *
 * It reads its own <script> tag's ?id= query param, fetches that widget's
 * public config, renders a minimal form, and posts submissions back to the
 * API — cross-origin, from whatever site the customer runs this on.
 */
(function () {
  function getCurrentScript() {
    return document.currentScript || document.querySelector('script[src*="widget.js"]');
  }

  function getApiOrigin(scriptSrc) {
    var a = document.createElement('a');
    a.href = scriptSrc;
    return a.origin;
  }

  function qs(url, key) {
    var params = new URL(url, window.location.href).searchParams;
    return params.get(key);
  }

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'style') node.style.cssText = attrs[k];
      else node.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) {
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return node;
  }

  function renderWidget(container, config, apiOrigin) {
    var form = el('form', { style: 'font-family: sans-serif; max-width: 320px;' });

    var title = el('h3', { style: 'margin: 0 0 4px;' }, [config.title]);
    form.appendChild(title);

    if (config.description) {
      form.appendChild(el('p', { style: 'margin: 0 0 12px; color: #555; font-size: 14px;' }, [config.description]));
    }

    config.fields.forEach(function (field) {
      var input = el('input', {
        name: field.name,
        type: field.type === 'textarea' ? 'text' : field.type,
        placeholder: field.label,
        required: field.required ? 'required' : null,
        style: 'display:block; width:100%; margin-bottom:8px; padding:8px; box-sizing:border-box;',
      });
      form.appendChild(input);
    });

    // Honeypot: visually hidden from humans, but present in the DOM for
    // naive bots that fill every field. Must stay named "website" to match
    // the server-side check.
    var honeypot = el('input', {
      type: 'text',
      name: 'website',
      tabindex: '-1',
      autocomplete: 'off',
      style: 'position:absolute; left:-9999px; width:1px; height:1px; opacity:0;',
    });
    form.appendChild(honeypot);

    var submitBtn = el('button', { type: 'submit', style: 'padding:8px 16px;' }, [config.buttonText || 'Submit']);
    form.appendChild(submitBtn);

    var status = el('div', { style: 'margin-top:8px; font-size:13px;' });
    form.appendChild(status);

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var formData = {};
      new FormData(form).forEach(function (value, key) {
        formData[key] = value;
      });

      status.textContent = 'Sending...';
      fetch(config.submitUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ widgetId: config.id, formData: formData }),
      })
        .then(function (resp) {
          return resp.json().then(function (body) {
            return { ok: resp.ok, body: body };
          });
        })
        .then(function (result) {
          if (result.ok) {
            status.textContent = 'Thanks! We got it.';
            form.reset();
          } else {
            status.textContent = (result.body && result.body.error) || 'Something went wrong.';
          }
        })
        .catch(function () {
          status.textContent = 'Network error — please try again.';
        });
    });

    container.appendChild(form);
  }

  var scriptTag = getCurrentScript();
  if (!scriptTag) return;

  var widgetId = qs(scriptTag.src, 'id');
  if (!widgetId) {
    console.error('[widget] missing ?id= on script tag');
    return;
  }

  var apiOrigin = getApiOrigin(scriptTag.src);
  var container = el('div', { id: 'flyrank-widget-' + widgetId });
  scriptTag.parentNode.insertBefore(container, scriptTag.nextSibling);

  fetch(apiOrigin + '/widgets/' + widgetId + '/config')
    .then(function (resp) {
      if (!resp.ok) throw new Error('config fetch failed');
      return resp.json();
    })
    .then(function (config) {
      renderWidget(container, config, apiOrigin);
    })
    .catch(function (err) {
      console.error('[widget] failed to load config', err);
    });
})();
