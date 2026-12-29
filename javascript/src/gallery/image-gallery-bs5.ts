import { observeBootstrapScroll } from "@/utils/body-scroll";

export default class ImageGalleryBs5 extends HTMLElement {
    currentImage: HTMLElement | null;
    currentModal: HTMLElement | null;
    private boundThumbnailClick: (event: Event) => void;
    private boundFooterClick: (event: Event) => void;
    private boundKeydown: (event: KeyboardEvent) => void;
    private pendingModalImage: HTMLImageElement | null;
    private pendingLoad: (() => void) | null = null;
    private pendingError: (() => void) | null = null;
    private imageDeadline: ReturnType<typeof setTimeout> | null = null;
    private loadingSequence: number;
    private showingAttempt: { modal: HTMLElement } | null = null;
    private closingModal: HTMLElement | null = null;
    private openingTrigger: HTMLAnchorElement | null = null;
    private boundModalHide = (event: Event) => {
        const modal = event.currentTarget as HTMLElement;
        this.closingModal = modal;
        const sequence = this.loadingSequence;
        // Bootstrap checks defaultPrevented after every hide listener has run.
        queueMicrotask(() => {
            if (event.defaultPrevented) {
                if (this.closingModal === modal) this.closingModal = null;
                return;
            }
            if (this.currentModal === modal && this.loadingSequence === sequence) this.cancelImageLoading();
        });
    };
    private boundModalHidden = (event: Event) => {
        if (this.closingModal === event.currentTarget) this.closingModal = null;
        if (event.currentTarget !== this.currentModal) return;
        this.cancelImageLoading();
        const trigger = this.openingTrigger;
        this.openingTrigger = null;
        const anotherModal = document.querySelector('.modal.show, .modal[aria-modal="true"]');
        if (this.isConnected && trigger?.isConnected && this.contains(trigger) && !anotherModal) {
            trigger.focus({ preventScroll: true });
        }
    };
	constructor () {
		super();
        this.currentImage = null;
        this.currentModal = null;
        this.boundThumbnailClick = this.handleThumbnailClick.bind(this);
        this.boundFooterClick = this.handleFooterClick.bind(this);
        this.boundKeydown = this.handleKeydown.bind(this);
        this.pendingModalImage = null;
        this.loadingSequence = 0;
    }
    static register(tagName: string):void {
        if ("customElements" in window) {
            customElements.define(tagName || "image-gallery-bs5", ImageGalleryBs5);
        }
    }
    replaceImage (direction: string):boolean {
        if (this.currentImage) {
            const which = this.currentImage.getAttribute(direction);
            if (!which || which === "false") {
                return false;
            }
            const targetElement = Array.from(this.querySelectorAll<HTMLImageElement>("img[id]"))
                .find(image => image.id === which && image.closest("image-gallery-bs5") === this);
            if (targetElement) {
                return this.setModalImage(targetElement);
            }
        }
        return false;
    }
    private resolveModal(link?: HTMLElement): HTMLElement | null {
        if (link) {
            const target = link.getAttribute("data-bs-target");
            if (target) {
                try {
                    // Blocks saved without an id render the same target in every gallery,
                    // so pick this gallery's match instead of the first one in the page.
                    const modals = Array.from(document.querySelectorAll<HTMLElement>(target));
                    return modals.find(modal => this.ownsModal(modal)) ?? null;
                } catch {
                    return null;
                }
            }
        }

        return this.querySelector<HTMLElement>(".modal");
    }

    private ownsModal(modal: HTMLElement): boolean {
        return modal.matches(".modal") && (modal.closest("image-gallery-bs5") === this || modal === this.currentModal);
    }

    private showModal(modal: HTMLElement, trigger: HTMLAnchorElement): void {
        const bootstrap = (window as unknown as { bootstrap?: any }).bootstrap;
        const modalApi = bootstrap?.Modal;
        if (modalApi) {
            const opening = { modal, event: null as Event | null };
            const sequence = this.loadingSequence;
            const markOpening = (event: Event) => {
                opening.event = event;
                this.showingAttempt = opening;
            };
            const markShown = () => {
                if (this.showingAttempt === opening) this.showingAttempt = null;
            };
            const cancelOpening = () => {
                modal.removeEventListener("shown.bs.modal", markShown);
                markShown();
                if (this.currentModal === modal && this.loadingSequence === sequence) {
                    this.cancelImageLoading();
                }
            };
            modal.addEventListener("show.bs.modal", markOpening, { once: true });
            modal.addEventListener("shown.bs.modal", markShown, { once: true });
            try {
                modalApi.getOrCreateInstance(modal).show();
            } catch (error) {
                cancelOpening();
                throw error;
            } finally {
                modal.removeEventListener("show.bs.modal", markOpening);
            }
            if (!opening.event) {
                modal.removeEventListener("shown.bs.modal", markShown);
            } else if (opening.event.defaultPrevented) {
                cancelOpening();
            } else if (this.currentModal === modal) {
                this.openingTrigger = trigger;
            }
            return;
        }

        modal.classList.add("show");
        modal.style.display = "block";
        modal.removeAttribute("aria-hidden");
        modal.setAttribute("aria-modal", "true");
        document.body.classList.add("modal-open");
        this.openingTrigger = trigger;
    }

    private getModalBody(modal: HTMLElement | null): HTMLElement | null {
        if (!modal) {
            return null;
        }
        return modal.querySelector<HTMLElement>(".modal-body");
    }

    private getModalImage(modal: HTMLElement | null): HTMLImageElement | null {
        if (!modal) {
            return null;
        }
        return modal.querySelector<HTMLImageElement>(".modal-body img");
    }

    private isModalImageReady(modalImage: HTMLImageElement): boolean {
        return modalImage.complete && modalImage.naturalWidth > 0;
    }

    private ensureLoadingIndicator(modalBody: HTMLElement): HTMLElement {
        let indicator = modalBody.querySelector<HTMLElement>(".cast-gallery-loading-indicator");
        if (!indicator) {
            indicator = document.createElement("div");
            indicator.className = "cast-gallery-loading-indicator";
            indicator.style.position = "absolute";
            indicator.style.inset = "0";
            indicator.style.display = "none";
            indicator.style.alignItems = "center";
            indicator.style.justifyContent = "center";
            indicator.style.zIndex = "1";
            indicator.style.pointerEvents = "none";

            const spinner = document.createElement("div");
            spinner.className = "spinner-border text-secondary";
            spinner.setAttribute("role", "status");
            spinner.setAttribute("aria-label", this.label("labelLoading", "Loading image"));
            indicator.appendChild(spinner);

            modalBody.appendChild(indicator);
        }
        return indicator;
    }

    private setLoadingState(modal: HTMLElement, loading: boolean): void {
        const modalBody = this.getModalBody(modal);
        if (!modalBody) {
            return;
        }
        modalBody.style.position = "relative";
        const indicator = this.ensureLoadingIndicator(modalBody);
        indicator.style.display = loading ? "flex" : "none";
        modalBody.setAttribute("aria-busy", loading ? "true" : "false");

        const modalImage = this.getModalImage(modal);
        if (!modalImage) {
            return;
        }
        modalImage.style.transition = "opacity 120ms ease";
        modalImage.style.opacity = loading ? "0" : "1";
    }

    private applyAspectRatioFromThumbnail(img: HTMLElement, modalImage: HTMLImageElement): void {
        const width = Number(img.getAttribute("data-modal-width") ?? "");
        const height = Number(img.getAttribute("data-modal-height") ?? "");
        if (width > 0 && height > 0) {
            modalImage.style.aspectRatio = `${width} / ${height}`;
            return;
        }
        modalImage.style.removeProperty("aspect-ratio");
    }

    private ensureModalMediaSizing(modalImage: HTMLImageElement): void {
        const modalPicture = modalImage.parentElement as HTMLElement | null;
        if (modalPicture) {
            modalPicture.style.display = "block";
            modalPicture.style.width = "100%";
        }
        const modalLink = modalPicture?.parentElement as HTMLElement | null;
        if (modalLink && modalLink.tagName.toLowerCase() === "a") {
            modalLink.style.display = "block";
            modalLink.style.width = "100%";
        }
    }

    private syncImageLoadingState(modal: HTMLElement, modalImage: HTMLImageElement): void {
        this.clearPendingImageListeners();
        modal.querySelector(".cast-gallery-error")?.remove();
        this.setLoadingState(modal, true);
        if (this.isModalImageReady(modalImage)) {
            this.setLoadingState(modal, false);
            return;
        }

        const sequence = this.loadingSequence;
        const thumbnail = this.currentImage;
        const finish = (failed: boolean) => {
            if (this.currentModal !== modal || this.loadingSequence !== sequence) return;
            this.clearPendingImageListeners();
            this.setLoadingState(modal, false);
            if (!failed) return;
            modalImage.style.opacity = "0";
            const error = document.createElement("div");
            error.className = "cast-gallery-error";
            error.setAttribute("role", "alert");
            const message = document.createElement("p");
            message.textContent = this.label("labelLoadError", "Could not load image.");
            const retry = document.createElement("button");
            retry.type = "button";
            retry.className = "btn btn-primary";
            retry.textContent = this.label("labelRetry", "Retry loading image");
            retry.addEventListener("click", () => {
                if (this.isConnected && thumbnail?.isConnected && this.currentImage === thumbnail) {
                    this.setModalImage(thumbnail, modal);
                }
            });
            const original = document.createElement("a");
            original.textContent = this.label("labelOpenOriginal", "Open original image");
            original.setAttribute("href", modalImage.closest("a")?.getAttribute("href") ?? "");
            error.append(message, retry, " ", original);
            this.getModalBody(modal)?.append(error);
        };
        this.pendingModalImage = modalImage;
        this.pendingLoad = () => finish(false);
        this.pendingError = () => finish(true);
        modalImage.addEventListener("load", this.pendingLoad, { once: true });
        modalImage.addEventListener("error", this.pendingError, { once: true });
        this.imageDeadline = setTimeout(this.pendingError, 10000);
    }

    private clearPendingImageListeners(): void {
        if (this.pendingModalImage) {
            if (this.pendingLoad) this.pendingModalImage.removeEventListener("load", this.pendingLoad);
            if (this.pendingError) this.pendingModalImage.removeEventListener("error", this.pendingError);
        }
        if (this.imageDeadline !== null) clearTimeout(this.imageDeadline);
        this.imageDeadline = null;
        this.pendingModalImage = null;
        this.pendingLoad = null;
        this.pendingError = null;
        this.loadingSequence++;
    }

    private cancelImageLoading(): void {
        this.clearPendingImageListeners();
        if (this.currentModal) this.setLoadingState(this.currentModal, false);
    }

    private bindModalEvents(modal: HTMLElement): void {
        modal.removeEventListener("hide.bs.modal", this.boundModalHide);
        modal.addEventListener("hide.bs.modal", this.boundModalHide);
        modal.removeEventListener("hidden.bs.modal", this.boundModalHidden);
        modal.addEventListener("hidden.bs.modal", this.boundModalHidden);
        const modalFooter = modal.querySelector(".modal-footer");
        if (modalFooter) {
            modalFooter.removeEventListener("click", this.boundFooterClick);
            modalFooter.addEventListener("click", this.boundFooterClick);
        }

        modal.removeEventListener("keydown", this.boundKeydown);
        modal.addEventListener("keydown", this.boundKeydown);
    }

    private unbindModalEvents(modal: HTMLElement): void {
        modal.removeEventListener("hide.bs.modal", this.boundModalHide);
        modal.removeEventListener("hidden.bs.modal", this.boundModalHidden);
        const modalFooter = modal.querySelector(".modal-footer");
        if (modalFooter) {
            modalFooter.removeEventListener("click", this.boundFooterClick);
        }
        modal.removeEventListener("keydown", this.boundKeydown);
    }

    private ensureModalInBody(modal: HTMLElement): void {
        // Bootstrap modals need to live at the document body to avoid scroll/clip issues.
        if (modal.parentElement !== document.body) {
            document.body.appendChild(modal);
        }
        if (this.id && !modal.hasAttribute("data-gallery-owner")) {
            modal.setAttribute("data-gallery-owner", this.id);
        }
        this.bindModalEvents(modal);
    }

    private cleanupModal(): void {
        this.cancelImageLoading();
        const modal = this.currentModal;
        if (modal && modal.parentElement === document.body) {
            // Retire this node permanently. Reconnection gets an unbound copy with
            // the original target ID; old transition callbacks only own the old node.
            const replacement = modal.cloneNode(true) as HTMLElement;
            replacement.classList.remove("show");
            replacement.style.display = "none";
            replacement.removeAttribute("aria-modal");
            replacement.setAttribute("aria-hidden", "true");
            replacement.removeAttribute("data-gallery-owner");
            modal.removeAttribute("id");
            this.append(replacement);
            this.unbindModalEvents(modal);
            const modalApi = (window as unknown as { bootstrap?: any }).bootstrap?.Modal;
            const instance = modalApi?.getInstance(modal);
            const otherModalIsActive = () => Array.from(document.querySelectorAll<HTMLElement>(".modal"))
                .some(other => other !== modal && (other.classList.contains("show") || other.getAttribute("aria-modal") === "true"));
            if (instance) {
                const overflow = document.body.style.overflow;
                const paddingRight = document.body.style.paddingRight;
                const dispose = () => {
                    modal.removeEventListener("shown.bs.modal", hide);
                    if (this.closingModal === modal) this.closingModal = null;
                    instance.dispose();
                    modal.remove();
                    // Bootstrap resets global body state even if a second modal is open.
                    if (otherModalIsActive()) {
                        document.body.classList.add("modal-open");
                        document.body.style.overflow = overflow;
                        document.body.style.paddingRight = paddingRight;
                    }
                };
                const hide = () => instance.hide();
                if (this.closingModal === modal || this.showingAttempt?.modal === modal || modal.classList.contains("show") || modal.style.display === "block") {
                    modal.addEventListener("hidden.bs.modal", dispose, { once: true });
                    // hide() is ignored during Bootstrap's opening transition.
                    modal.addEventListener("shown.bs.modal", hide, { once: true });
                    hide();
                } else {
                    dispose();
                }
            } else {
                const wasOpen = modal.classList.contains("show");
                modal.remove();
                if (wasOpen && !otherModalIsActive()) document.body.classList.remove("modal-open");
            }
        }
        this.currentModal = null;
        this.showingAttempt = null;
        this.currentImage = null;
    }

    // Put the modal back into the gallery it was opened from.
    returnModal(): void {
        this.openingTrigger = null;
        this.cleanupModal();
    }

    // Server-rendered (translated) labels come from data-label-* attributes on
    // the element; markup without them keeps the English defaults.
    private label(key: string, fallback: string): string {
        return this.dataset[key] || fallback;
    }

    setModalImage(img: HTMLElement, modal?: HTMLElement | null):boolean {
        if (img.closest("image-gallery-bs5") !== this || !img.matches("img")) return false;
        const thumbnailPicture = img.parentElement;
        const thumbnailSource = thumbnailPicture?.querySelector("source");
        const resolvedModal = modal ?? this.currentModal ?? this.resolveModal();
        if (!thumbnailSource || !resolvedModal || !this.ownsModal(resolvedModal)) return false;
        const modalBody = resolvedModal.querySelector(".modal-body");
        const modalFooter = resolvedModal.querySelector(".modal-footer");
        const modalSource = modalBody?.querySelector("source");
        const modalImage = modalBody?.querySelector("img");
        const modalLink = modalImage?.closest("a");
        if (!modalBody || !modalFooter || !modalSource || !modalImage || !modalLink) return false;
        const fullUrl = img.closest("a[data-full]")?.getAttribute("data-full") ?? "";
        // Commit ownership only after the whole thumbnail/modal shape is usable.
        this.ensureModalInBody(resolvedModal);
        this.currentImage = img;
        this.currentModal = resolvedModal;

        const sourceAttributes = [
            { attr: "data-modal-srcset", prop: "srcset" },
            { attr: "data-modal-src", prop: "src" },
            { attr: "type", prop: "type" },
            { attr: "data-modal-sizes", prop: "sizes" },
        ];

        for (const { attr, prop } of sourceAttributes) {
            const value = thumbnailSource.getAttribute(attr);
            if (value !== null) {
                modalSource.setAttribute(prop, value);
            } else {
                modalSource.removeAttribute(prop);
            }
        }

        const imgAttributes = [
            { attr: "alt", prop: "alt" },
            { attr: "data-prev", prop: "data-prev" },
            { attr: "data-next", prop: "data-next" },
            { attr: "data-modal-src", prop: "src" },
            { attr: "data-modal-srcset", prop: "srcset" },
            { attr: "data-modal-sizes", prop: "sizes" },
            { attr: "data-modal-height", prop: "height"},
            { attr: "data-modal-width", prop: "width"},
        ];

        modalLink.setAttribute("href", fullUrl);
        for (const { attr, prop } of imgAttributes) {
            const value = img.getAttribute(attr);
            if (value !== null) {
                modalImage.setAttribute(prop, value);
            } else {
                modalImage.removeAttribute(prop);
            }
        }
        if (!img.hasAttribute("data-modal-width")) {
            modalImage.removeAttribute("width");
        }
        if (!img.hasAttribute("data-modal-height")) {
            modalImage.removeAttribute("height");
        }
        this.ensureModalMediaSizing(modalImage);
        this.applyAspectRatioFromThumbnail(img, modalImage);
        this.syncImageLoadingState(resolvedModal, modalImage);

        const focused = document.activeElement;
        const focusedNavigation = focused instanceof HTMLButtonElement && modalFooter.contains(focused)
            && (focused.id === "data-prev" || focused.id === "data-next") ? focused : null;
        const controls = ["data-prev", "data-next"].map(direction => {
            let button = modalFooter.querySelector<HTMLButtonElement>(`#${direction}`);
            if (!button) {
                button = document.createElement("button");
                button.id = direction;
                button.type = "button";
                button.className = "btn btn-primary";
                button.textContent = direction === "data-prev"
                    ? this.label("labelPrevious", "Prev")
                    : this.label("labelNext", "Next");
                modalFooter.appendChild(button);
            }
            const reference = modalImage.getAttribute(direction);
            button.disabled = !reference || reference === "false";
            button.classList.toggle("disabled", button.disabled);
            return button;
        });
        if (focusedNavigation?.disabled) {
            const fallback = controls.find(button => !button.disabled) ?? resolvedModal;
            if (fallback === resolvedModal && !fallback.hasAttribute("tabindex")) fallback.setAttribute("tabindex", "-1");
            fallback.focus({ preventScroll: true });
        }
        return true;
    }

    private handleThumbnailClick(event: Event) {
        const click = event as MouseEvent;
        const link = event.currentTarget as HTMLAnchorElement;
        if (event.defaultPrevented || click.button > 0 || click.metaKey || click.ctrlKey || click.shiftKey || click.altKey
            || link.hasAttribute("download") || (link.target && link.target.toLowerCase() !== "_self")) {
            return;
        }
        const img = link.querySelector("img");
        const modal = this.resolveModal(link);
        if (!img || !modal || !this.setModalImage(img, modal)) return;
        event.preventDefault();
        event.stopPropagation();
        this.showModal(modal, link);
    }

    private handleFooterClick(event: Event) {
        const target = event.target as Element;
        if (target.matches("#data-prev, #data-next")) {
            this.replaceImage(target.id);
        }
    }

    private handleKeydown(event: KeyboardEvent) {
        if (event.defaultPrevented || event.isComposing || event.keyCode === 229
            || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        const target = event.target;
        if (target instanceof Element && target.closest('input, textarea, select, button, a[href], summary, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="slider"], [role="spinbutton"]')) return;
        const direction = event.key === "ArrowLeft" ? "data-prev" : event.key === "ArrowRight" ? "data-next" : null;
        if (direction && this.replaceImage(direction)) event.preventDefault();
    }

    connectedCallback() {
        observeBootstrapScroll();
        // Add event listeners to thumbnail links - click -> open modal image
        let thumbnailLinks = this.querySelectorAll(".cast-gallery-container > a");
        thumbnailLinks.forEach((link) => {
            // Disable Bootstrap's data-api auto-open so we can control modal timing.
            if (link.hasAttribute("data-bs-toggle")) {
                link.setAttribute("data-gallery-bs-toggle", link.getAttribute("data-bs-toggle") ?? "modal");
                link.removeAttribute("data-bs-toggle");
            }

            // htmx history restore can bring back stale marker classes without listeners.
            // Always re-bind to the current component instance.
            link.removeEventListener("click", this.boundThumbnailClick);
            link.addEventListener("click", this.boundThumbnailClick);
        });
    }

    disconnectedCallback() {
        // Remove event listeners from thumbnail links
        let thumbnailLinks = this.querySelectorAll(".cast-gallery-container > a");
        thumbnailLinks.forEach((link) => {
            link.removeEventListener("click", this.boundThumbnailClick);
        });
        this.returnModal();
    }
}

// Define the new web component
ImageGalleryBs5.register("image-gallery-bs5");

function closeModalAtOnce(modal: HTMLElement): void {
    const instance = (window as unknown as { bootstrap?: any }).bootstrap?.Modal?.getInstance(modal);
    if (!instance) return;
    const animated = modal.classList.contains("fade");
    modal.classList.remove("fade");
    // Bootstrap ignores hide() while the modal is still opening or closing, so end
    // that first. It waits for the dialog to open and for the modal to close.
    for (const element of [modal.querySelector(".modal-dialog"), modal]) {
        element?.dispatchEvent(new Event("transitionend"));
    }
    instance.hide();
    if (animated) modal.classList.add("fade");
}

// For Back, htmx stores only the markup of its history element. An opened modal
// lives at the end of the body, so the stored gallery would have none.
document.addEventListener("htmx:beforeHistorySave", (event) => {
    const historyElement = (event as CustomEvent<{ historyElt?: Element }>).detail?.historyElt;
    historyElement?.querySelectorAll("image-gallery-bs5").forEach((gallery) => {
        if (gallery instanceof ImageGalleryBs5) gallery.returnModal();
    });
    // The modal of an HTMX gallery stays in the list. Close an open one, or its
    // backdrop stays over the page that comes back.
    historyElement?.querySelectorAll<HTMLElement>('.modal[aria-modal="true"]').forEach(closeModalAtOnce);
});

// Arrow keys page the open HTMX gallery (gallery_modal.html). A key filter in
// data-hx-trigger would need 'unsafe-eval' in a Content-Security-Policy.
document.addEventListener("keyup", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    if (event.target instanceof Element
        && event.target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
    document.querySelector<HTMLElement>(`.modal.show [data-cast-gallery-key="${event.key}"]`)?.click();
});
