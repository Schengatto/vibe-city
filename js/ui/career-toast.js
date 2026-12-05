const CAREER_TOAST_SHOW_MS = 2500;
const CAREER_TOAST_GAP_MS = 250;
const CAREER_TOAST_QUEUE_MAX = 8;

const careerToastQueue = {
  pending: [],
  busy: false,
  push(text) {
    if (typeof text !== 'string' || !text || this.pending.length >= CAREER_TOAST_QUEUE_MAX) return;
    this.pending.push(text);
    if (!this.busy) this.showNext();
  },
  showNext() {
    const text = this.pending.shift();
    const element = document.getElementById('careerToast');
    this.busy = text !== undefined && element !== null;
    if (!this.busy) return;
    element.textContent = text;
    element.classList.add('show');
    setTimeout(() => this.hide(element), CAREER_TOAST_SHOW_MS);
  },
  hide(element) {
    element.classList.remove('show');
    setTimeout(() => this.showNext(), CAREER_TOAST_GAP_MS);
  },
};
