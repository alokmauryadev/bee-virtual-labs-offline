// Offline Stubs for Virtual Labs widgets
(function() {
    if (typeof window !== 'undefined' && window.customElements) {
        if (!customElements.get('rating-display')) {
            customElements.define('rating-display', class extends HTMLElement {
                connectedCallback() {
                    this.innerHTML = '<span style="color: #ffc107; font-weight: bold; font-size: 1.1rem;">★★★★☆ 4.5</span>';
                }
            });
        }
        if (!customElements.get('rating-submit')) {
            customElements.define('rating-submit', class extends HTMLElement {
                connectedCallback() {
                    this.style.display = 'none';
                }
            });
        }
        if (!customElements.get('bug-report')) {
            customElements.define('bug-report', class extends HTMLElement {
                connectedCallback() {
                    this.style.display = 'none';
                }
            });
        }
    }
})();
