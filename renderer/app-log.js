'use strict';

/* ---------------- Log ---------------- */

function addLog({ status = 'info', title = '', detail = '', meta = '' }) {
  if (!els.console) return;
  if (els.consoleEmpty) els.consoleEmpty.hidden = true;

  const line = document.createElement('div');
  line.className = 'log-line';
  line.dataset.status = status;

  const time = document.createElement('span');
  time.className = 'log-time';
  time.textContent = new Date().toLocaleTimeString('en-US', { hour12: false });

  const bullet = document.createElement('span');
  bullet.className = 'log-bullet';

  const content = document.createElement('div');
  content.className = 'log-content';

  const heading = document.createElement('strong');
  heading.textContent = title;
  content.append(heading);

  if (detail) {
    const paragraph = document.createElement('span');
    paragraph.className = 'log-detail';
    paragraph.textContent = detail;
    content.append(paragraph);
  }

  if (meta) {
    const metaLine = document.createElement('span');
    metaLine.className = 'log-meta';
    metaLine.textContent = meta;
    content.append(metaLine);
  }

  line.append(time, bullet, content);
  els.console.append(line);
  const lines = els.console.querySelectorAll('.log-line');
  if (lines.length > MAX_LOG_LINES) {
    for (let index = 0; index < lines.length - MAX_LOG_LINES; index += 1) {
      lines[index].remove();
    }
  }
  els.console.scrollTop = els.console.scrollHeight;
}

function setLogState(label, status) {
  els.logState.textContent = label;
  if (status) els.logState.dataset.state = status;
  else delete els.logState.dataset.state;
}

function showToast(message, type = 'ok') {
  els.toast.textContent = message;
  els.toast.dataset.type = type;
  els.toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('is-visible'), 4200);
}

function setAdvStatus(message, type = 'info') {
  els.advStatus.textContent = message;
  els.advStatus.dataset.type = type;
}

