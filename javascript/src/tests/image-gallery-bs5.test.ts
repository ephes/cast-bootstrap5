import { expect, test, describe, beforeEach, afterEach, vi } from "vitest";
import ImageGalleryBs5 from "@/gallery/image-gallery-bs5";
import { JSDOM } from "jsdom";


describe("image gallery test", () => {
    let dom: JSDOM;
    let document: Document;

    beforeEach(() => {
        dom = new JSDOM();
        document = dom.window.document;
        global.document = document;
        global.window = dom.window as any;
        global.HTMLElement = dom.window.HTMLElement;
        global.customElements = dom.window.customElements;
        global.Element = dom.window.Element;

        // Register the custom element
        ImageGalleryBs5.register("image-gallery-bs5");
    });

    afterEach(() => {
        dom.window.close();
    });

    test("gallery test current image is null", () => {
        const gallery = new ImageGalleryBs5()
        expect(gallery.currentImage).toBe(null)
    })

    test("gallery handles duplicate images correctly", () => {
        // Create gallery instance and set its content
        const gallery = new ImageGalleryBs5();
        gallery.id = "gallery-test";

        gallery.innerHTML = `
            <div class="cast-gallery-container">
                <a class="cast-image-gallery-thumbnail" data-full="full-image.jpg">
                    <picture>
                        <source data-modal-srcset="test.jpg" />
                        <img id="img-0" data-prev="false" data-next="img-1" alt="Image 1" />
                    </picture>
                </a>
                <a class="cast-image-gallery-thumbnail" data-full="full-image.jpg">
                    <picture>
                        <source data-modal-srcset="test.jpg" />
                        <img id="img-1" data-prev="img-0" data-next="img-2" alt="Image 2" />
                    </picture>
                </a>
                <a class="cast-image-gallery-thumbnail" data-full="full-image.jpg">
                    <picture>
                        <source data-modal-srcset="test.jpg" />
                        <img id="img-2" data-prev="img-1" data-next="img-3" alt="Duplicate of Image 1" />
                    </picture>
                </a>
                <a class="cast-image-gallery-thumbnail" data-full="full-image.jpg">
                    <picture>
                        <source data-modal-srcset="test.jpg" />
                        <img id="img-3" data-prev="img-2" data-next="img-4" alt="Image 3" />
                    </picture>
                </a>
                <a class="cast-image-gallery-thumbnail" data-full="full-image.jpg">
                    <picture>
                        <source data-modal-srcset="test.jpg" />
                        <img id="img-4" data-prev="img-3" data-next="false" alt="Duplicate of Image 2" />
                    </picture>
                </a>
            </div>
            <div id="gallery-test" class="modal">
                <div class="modal-body">
                    <a><picture><source /><img /></picture></a>
                </div>
                <div class="modal-footer"></div>
            </div>
        `;

        document.body.appendChild(gallery);

        // Test navigation to each unique image using position-based IDs
        const img0 = document.querySelector("#img-0") as HTMLElement;
        const img1 = document.querySelector("#img-1") as HTMLElement;
        const img2 = document.querySelector("#img-2") as HTMLElement;
        const img3 = document.querySelector("#img-3") as HTMLElement;
        const img4 = document.querySelector("#img-4") as HTMLElement;

        // Verify all images are found with unique IDs
        expect(img0).toBeTruthy();
        expect(img1).toBeTruthy();
        expect(img2).toBeTruthy();
        expect(img3).toBeTruthy();
        expect(img4).toBeTruthy();

        // Test that setModalImage works for each image
        gallery.setModalImage(img0);
        expect(gallery.currentImage).toBe(img0);

        // Test navigation from first image
        gallery.replaceImage("data-next");
        expect(gallery.querySelector("#img-1")).toBeTruthy();

        // Test navigation through all images
        gallery.setModalImage(img2);
        gallery.replaceImage("data-prev");
        expect(gallery.querySelector("#img-1")).toBeTruthy();

        gallery.replaceImage("data-next");
        expect(gallery.querySelector("#img-2")).toBeTruthy();
    });

    test("captioned thumbnail opens the full-size link through its figure wrapper", () => {
        const gallery = new ImageGalleryBs5();
        gallery.innerHTML = `
            <div class="cast-gallery-container">
                <a class="cast-image-gallery-thumbnail" data-bs-target="#caption-modal" data-full="full-caption.jpg">
                    <figure>
                        <picture>
                            <source data-modal-srcset="test.avif" />
                            <img id="caption-img" data-modal-src="modal.jpg" data-prev="false" data-next="false" alt="Image" />
                        </picture>
                        <figcaption>Entry caption</figcaption>
                    </figure>
                </a>
            </div>
            <div id="caption-modal" class="modal">
                <div class="modal-body"><a><picture><source /><img /></picture></a></div>
                <div class="modal-footer"></div>
            </div>
        `;
        document.body.appendChild(gallery);
        // The full-size URL belongs to the data-bearing anchor, independent of styling.
        gallery.querySelector("a[data-full]")?.removeAttribute("class");
        const caption = gallery.querySelector("figcaption") as HTMLElement;
        caption.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, cancelable: true }));
        expect(gallery.currentImage?.id).toBe("caption-img");
        expect(document.querySelector("#caption-modal .modal-body a")?.getAttribute("href")).toBe("full-caption.jpg");
    });

    test("gallery navigation buttons disabled correctly at boundaries", () => {
        // Create gallery instance and set its content
        const gallery = new ImageGalleryBs5();
        gallery.id = "gallery-test";

        gallery.innerHTML = `
            <div class="cast-gallery-container">
                <a class="cast-image-gallery-thumbnail" data-full="full-image.jpg">
                    <picture>
                        <source data-modal-srcset="test.jpg" />
                        <img id="img-0" data-prev="false" data-next="img-1" alt="First" />
                    </picture>
                </a>
                <a class="cast-image-gallery-thumbnail" data-full="full-image.jpg">
                    <picture>
                        <source data-modal-srcset="test.jpg" />
                        <img id="img-1" data-prev="img-0" data-next="false" alt="Last" />
                    </picture>
                </a>
            </div>
            <div id="gallery-test" class="modal">
                <div class="modal-body">
                    <a><picture><source /><img /></picture></a>
                </div>
                <div class="modal-footer"></div>
            </div>
        `;

        document.body.appendChild(gallery);
        const firstImg = document.querySelector("#img-0") as HTMLElement;
        const lastImg = document.querySelector("#img-1") as HTMLElement;

        // Test first image - prev should be disabled
        gallery.setModalImage(firstImg);
        gallery.replaceImage("data-prev");
        expect(gallery.currentImage).toBe(firstImg); // Should not change

        // Test last image - next should be disabled
        gallery.setModalImage(lastImg);
        gallery.replaceImage("data-next");
        expect(gallery.currentImage).toBe(lastImg); // Should not change
    });

    test("connectedCallback disables bootstrap data-api modal trigger", () => {
        const gallery = new ImageGalleryBs5();
        gallery.innerHTML = `
            <div class="cast-gallery-container">
                <a class="cast-image-gallery-thumbnail" data-bs-toggle="modal" data-bs-target="#gallery-modal">
                    <picture><source /><img id="img-0" /></picture>
                </a>
            </div>
            <div id="gallery-modal" class="modal">
                <div class="modal-body"><a><picture><source /><img /></picture></a></div>
                <div class="modal-footer"></div>
            </div>
        `;

        document.body.appendChild(gallery);
        gallery.connectedCallback();

        const thumbnailLink = gallery.querySelector(".cast-image-gallery-thumbnail") as HTMLElement;
        expect(thumbnailLink.hasAttribute("data-bs-toggle")).toBe(false);
        expect(thumbnailLink.getAttribute("data-gallery-bs-toggle")).toBe("modal");
    });

    test("connectedCallback rebinds listeners when htmx restore leaves stale marker classes", () => {
        const gallery = new ImageGalleryBs5();
        gallery.id = "gallery-test";
        gallery.innerHTML = `
            <div class="cast-gallery-container">
                <a
                  class="cast-image-gallery-thumbnail event-added"
                  data-bs-target="#gallery-modal"
                  data-full="full-image.jpg"
                >
                    <picture>
                        <source data-modal-srcset="test.jpg" />
                        <img id="img-0" data-prev="false" data-next="false" alt="Image 1" />
                    </picture>
                </a>
            </div>
            <div id="gallery-modal" class="modal">
                <div class="modal-body">
                    <a><picture><source /><img /></picture></a>
                </div>
                <div class="modal-footer"></div>
            </div>
        `;

        document.body.appendChild(gallery);
        gallery.connectedCallback();

        const setModalImageSpy = vi.spyOn(gallery, "setModalImage");
        const thumbnailLink = gallery.querySelector(".cast-image-gallery-thumbnail") as HTMLElement;
        const img = gallery.querySelector("#img-0") as HTMLElement;
        const clickEvent = new dom.window.MouseEvent("click", { bubbles: true, cancelable: true });
        const dispatchResult = thumbnailLink.dispatchEvent(clickEvent);

        expect(dispatchResult).toBe(false);
        expect(gallery.currentImage).toBe(img);
        expect(setModalImageSpy).toHaveBeenCalledTimes(1);
    });

    test("connectedCallback does not create duplicate thumbnail listeners on repeated calls", () => {
        const gallery = new ImageGalleryBs5();
        gallery.id = "gallery-test";
        gallery.innerHTML = `
            <div class="cast-gallery-container">
                <a class="cast-image-gallery-thumbnail" data-bs-target="#gallery-modal" data-full="full-image.jpg">
                    <picture>
                        <source data-modal-srcset="test.jpg" />
                        <img id="img-0" data-prev="false" data-next="false" alt="Image 1" />
                    </picture>
                </a>
            </div>
            <div id="gallery-modal" class="modal">
                <div class="modal-body">
                    <a><picture><source /><img /></picture></a>
                </div>
                <div class="modal-footer"></div>
            </div>
        `;

        document.body.appendChild(gallery);
        gallery.connectedCallback();
        gallery.connectedCallback();

        const setModalImageSpy = vi.spyOn(gallery, "setModalImage");
        const thumbnailLink = gallery.querySelector(".cast-image-gallery-thumbnail") as HTMLElement;
        thumbnailLink.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, cancelable: true }));

        expect(setModalImageSpy).toHaveBeenCalledTimes(1);
    });

    test("disconnectedCallback removes thumbnail listeners", () => {
        const gallery = new ImageGalleryBs5();
        gallery.id = "gallery-test";
        gallery.innerHTML = `
            <div class="cast-gallery-container">
                <a class="cast-image-gallery-thumbnail" data-bs-target="#gallery-modal" data-full="full-image.jpg">
                    <picture>
                        <source data-modal-srcset="test.jpg" />
                        <img id="img-0" data-prev="false" data-next="false" alt="Image 1" />
                    </picture>
                </a>
            </div>
            <div id="gallery-modal" class="modal">
                <div class="modal-body">
                    <a><picture><source /><img /></picture></a>
                </div>
                <div class="modal-footer"></div>
            </div>
        `;

        document.body.appendChild(gallery);
        gallery.connectedCallback();
        gallery.disconnectedCallback();

        const setModalImageSpy = vi.spyOn(gallery, "setModalImage");
        const thumbnailLink = gallery.querySelector(".cast-image-gallery-thumbnail") as HTMLElement;
        const dispatchResult = thumbnailLink.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, cancelable: true }));

        expect(dispatchResult).toBe(true);
        expect(setModalImageSpy).not.toHaveBeenCalled();
    });

    test("bindModalEvents does not create duplicate footer listeners", () => {
        const gallery = new ImageGalleryBs5();
        gallery.id = "gallery-test";
        gallery.innerHTML = `
            <div class="cast-gallery-container">
                <a class="cast-image-gallery-thumbnail" data-bs-target="#gallery-modal" data-full="full-image.jpg">
                    <picture>
                        <source data-modal-srcset="test.jpg" />
                        <img id="img-0" data-prev="false" data-next="img-1" alt="Image 1" />
                    </picture>
                </a>
                <a class="cast-image-gallery-thumbnail" data-bs-target="#gallery-modal" data-full="full-image-2.jpg">
                    <picture>
                        <source data-modal-srcset="test-2.jpg" />
                        <img id="img-1" data-prev="img-0" data-next="false" alt="Image 2" />
                    </picture>
                </a>
            </div>
            <div id="gallery-modal" class="modal">
                <div class="modal-body">
                    <a><picture><source /><img /></picture></a>
                </div>
                <div class="modal-footer"></div>
            </div>
        `;

        document.body.appendChild(gallery);

        const img0 = gallery.querySelector("#img-0") as HTMLElement;
        const replaceImageSpy = vi.spyOn(gallery, "replaceImage");

        gallery.setModalImage(img0);
        gallery.setModalImage(img0);

        const prevButton = document.querySelector("#data-prev") as HTMLButtonElement;
        prevButton.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, cancelable: true }));

        expect(replaceImageSpy).toHaveBeenCalledTimes(1);
    });

    test("gallery opens modal immediately even while image is loading", () => {
        const gallery = new ImageGalleryBs5();
        gallery.id = "gallery-test";
        gallery.innerHTML = `
            <div class="cast-gallery-container">
                <a class="cast-image-gallery-thumbnail" data-bs-target="#gallery-modal" data-full="full-image.jpg">
                    <picture>
                        <source data-modal-src="modal.avif" data-modal-srcset="modal.avif 1000w" data-modal-sizes="100vw" type="image/avif" />
                        <img
                          id="img-0"
                          data-modal-src="modal.jpg"
                          data-modal-srcset="modal.jpg 1000w"
                          data-modal-sizes="100vw"
                          data-modal-width="1000"
                          data-modal-height="500"
                          data-prev="false"
                          data-next="false"
                          alt="First"
                        />
                    </picture>
                </a>
            </div>
            <div id="gallery-modal" class="modal">
                <div class="modal-body">
                    <a><picture><source /><img /></picture></a>
                </div>
                <div class="modal-footer"></div>
            </div>
        `;

        document.body.appendChild(gallery);
        gallery.connectedCallback();

        const showModalSpy = vi.spyOn(gallery as any, "showModal");
        const thumbnailLink = gallery.querySelector(".cast-image-gallery-thumbnail") as HTMLElement;
        const modalImage = gallery.querySelector("#gallery-modal .modal-body img") as HTMLImageElement;
        const modalBody = gallery.querySelector("#gallery-modal .modal-body") as HTMLElement;

        Object.defineProperty(modalImage, "complete", { configurable: true, get: () => false });
        Object.defineProperty(modalImage, "naturalWidth", { configurable: true, get: () => 0 });

        thumbnailLink.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, cancelable: true }));
        expect(showModalSpy).toHaveBeenCalledTimes(1);
        expect(modalBody.getAttribute("aria-busy")).toBe("true");
        expect(modalImage.style.opacity).toBe("0");
    });

    test("gallery removes loading state when image load finishes", () => {
        const gallery = new ImageGalleryBs5();
        gallery.id = "gallery-test";
        gallery.innerHTML = `
            <div class="cast-gallery-container">
                <a class="cast-image-gallery-thumbnail" data-bs-target="#gallery-modal" data-full="full-image.jpg">
                    <picture>
                        <source data-modal-src="modal.avif" data-modal-srcset="modal.avif 1000w" data-modal-sizes="100vw" type="image/avif" />
                        <img
                          id="img-0"
                          data-modal-src="modal.jpg"
                          data-modal-srcset="modal.jpg 1000w"
                          data-modal-sizes="100vw"
                          data-modal-width="1000"
                          data-modal-height="500"
                          data-prev="false"
                          data-next="false"
                          alt="First"
                        />
                    </picture>
                </a>
            </div>
            <div id="gallery-modal" class="modal">
                <div class="modal-body">
                    <a><picture><source /><img /></picture></a>
                </div>
                <div class="modal-footer"></div>
            </div>
        `;

        document.body.appendChild(gallery);
        gallery.connectedCallback();

        const thumbnailLink = gallery.querySelector(".cast-image-gallery-thumbnail") as HTMLElement;
        const modalImage = gallery.querySelector("#gallery-modal .modal-body img") as HTMLImageElement;
        const modalBody = gallery.querySelector("#gallery-modal .modal-body") as HTMLElement;

        Object.defineProperty(modalImage, "complete", { configurable: true, get: () => false });
        Object.defineProperty(modalImage, "naturalWidth", { configurable: true, get: () => 0 });

        thumbnailLink.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, cancelable: true }));
        expect(modalBody.getAttribute("aria-busy")).toBe("true");
        expect(modalImage.style.opacity).toBe("0");

        modalImage.dispatchEvent(new dom.window.Event("load"));
        expect(modalBody.getAttribute("aria-busy")).toBe("false");
        expect(modalImage.style.opacity).toBe("1");
    });

    test("gallery removes loading state when image load fails", () => {
        const gallery = new ImageGalleryBs5();
        gallery.id = "gallery-test";
        gallery.innerHTML = `
            <div class="cast-gallery-container">
                <a class="cast-image-gallery-thumbnail" data-bs-target="#gallery-modal" data-full="full-image.jpg">
                    <picture>
                        <source data-modal-src="modal.avif" data-modal-srcset="modal.avif 1000w" data-modal-sizes="100vw" type="image/avif" />
                        <img
                          id="img-0"
                          data-modal-src="modal.jpg"
                          data-modal-srcset="modal.jpg 1000w"
                          data-modal-sizes="100vw"
                          data-modal-width="1000"
                          data-modal-height="500"
                          data-prev="false"
                          data-next="false"
                          alt="First"
                        />
                    </picture>
                </a>
            </div>
            <div id="gallery-modal" class="modal">
                <div class="modal-body">
                    <a><picture><source /><img /></picture></a>
                </div>
                <div class="modal-footer"></div>
            </div>
        `;

        document.body.appendChild(gallery);
        gallery.connectedCallback();

        const thumbnailLink = gallery.querySelector(".cast-image-gallery-thumbnail") as HTMLElement;
        const modalImage = gallery.querySelector("#gallery-modal .modal-body img") as HTMLImageElement;
        const modalBody = gallery.querySelector("#gallery-modal .modal-body") as HTMLElement;

        Object.defineProperty(modalImage, "complete", { configurable: true, get: () => false });
        Object.defineProperty(modalImage, "naturalWidth", { configurable: true, get: () => 0 });

        thumbnailLink.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, cancelable: true }));
        expect(modalBody.getAttribute("aria-busy")).toBe("true");
        expect(modalImage.style.opacity).toBe("0");

        modalImage.dispatchEvent(new dom.window.Event("error"));
        expect(modalBody.getAttribute("aria-busy")).toBe("false");
        expect(modalImage.style.opacity).toBe("0");
        expect(modalBody.querySelector('[role="alert"]')?.textContent).toContain("Could not load image");
    });

    test("gallery uses server-rendered labels for generated controls and errors", () => {
        const gallery = new ImageGalleryBs5();
        gallery.id = "gallery-test";
        const labels: Record<string, string> = {
            "data-label-previous": "Zurück",
            "data-label-next": "Weiter",
            "data-label-loading": "Bild wird geladen",
            "data-label-load-error": "Bild konnte nicht geladen werden.",
            "data-label-retry": "Bild erneut laden",
            "data-label-open-original": "Originalbild öffnen",
        };
        for (const [name, value] of Object.entries(labels)) gallery.setAttribute(name, value);
        gallery.innerHTML = `
            <div class="cast-gallery-container">
                <a class="cast-image-gallery-thumbnail" data-bs-target="#gallery-modal" data-full="image-0.jpg">
                    <picture>
                        <source data-modal-srcset="modal-0.avif 1000w" type="image/avif" />
                        <img id="img-0" data-modal-src="modal-0.jpg" data-prev="false" data-next="img-1" alt="First" />
                    </picture>
                </a>
                <a class="cast-image-gallery-thumbnail" data-bs-target="#gallery-modal" data-full="image-1.jpg">
                    <picture>
                        <source data-modal-srcset="modal-1.avif 1000w" type="image/avif" />
                        <img id="img-1" data-modal-src="modal-1.jpg" data-prev="img-0" data-next="false" alt="Second" />
                    </picture>
                </a>
            </div>
            <div id="gallery-modal" class="modal">
                <div class="modal-body">
                    <a><picture><source /><img /></picture></a>
                </div>
                <div class="modal-footer"></div>
            </div>
        `;

        document.body.appendChild(gallery);
        gallery.connectedCallback();

        const modalImage = gallery.querySelector("#gallery-modal .modal-body img") as HTMLImageElement;
        const modalBody = gallery.querySelector("#gallery-modal .modal-body") as HTMLElement;
        Object.defineProperty(modalImage, "complete", { configurable: true, get: () => false });
        Object.defineProperty(modalImage, "naturalWidth", { configurable: true, get: () => 0 });

        const thumbnailLink = gallery.querySelector(".cast-image-gallery-thumbnail") as HTMLElement;
        thumbnailLink.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, cancelable: true }));
        expect(document.querySelector("#data-prev")?.textContent).toBe("Zurück");
        expect(document.querySelector("#data-next")?.textContent).toBe("Weiter");
        expect(modalBody.querySelector('[role="status"]')?.getAttribute("aria-label")).toBe("Bild wird geladen");

        modalImage.dispatchEvent(new dom.window.Event("error"));
        const alert = modalBody.querySelector('[role="alert"]') as HTMLElement;
        expect(alert.querySelector("p")?.textContent).toBe("Bild konnte nicht geladen werden.");
        expect(alert.querySelector("button")?.textContent).toBe("Bild erneut laden");
        expect(alert.querySelector("a")?.textContent).toBe("Originalbild öffnen");
    });

    test("gallery keeps English control labels without server-rendered labels", () => {
        const gallery = new ImageGalleryBs5();
        gallery.innerHTML = `
            <div class="cast-gallery-container">
                <a class="cast-image-gallery-thumbnail" data-bs-target="#plain-modal" data-full="image-0.jpg">
                    <picture>
                        <source data-modal-srcset="modal-0.avif 1000w" type="image/avif" />
                        <img id="plain-img" data-modal-src="modal-0.jpg" data-prev="false" data-next="false" alt="First" />
                    </picture>
                </a>
            </div>
            <div id="plain-modal" class="modal">
                <div class="modal-body"><a><picture><source /><img /></picture></a></div>
                <div class="modal-footer"></div>
            </div>
        `;
        document.body.appendChild(gallery);
        gallery.setModalImage(gallery.querySelector("#plain-img") as HTMLElement);
        expect(document.querySelector("#data-prev")?.textContent).toBe("Prev");
        expect(document.querySelector("#data-next")?.textContent).toBe("Next");
    });

    test("gallery clears old loading listeners on rapid navigation", () => {
        const gallery = new ImageGalleryBs5();
        gallery.id = "gallery-test";
        gallery.innerHTML = `
            <div class="cast-gallery-container">
                <a class="cast-image-gallery-thumbnail" data-bs-target="#gallery-modal" data-full="image-0.jpg">
                    <picture>
                        <source data-modal-src="modal-0.avif" data-modal-srcset="modal-0.avif 1000w" data-modal-sizes="100vw" type="image/avif" />
                        <img id="img-0" data-modal-src="modal-0.jpg" data-modal-srcset="modal-0.jpg 1000w" data-modal-sizes="100vw" data-modal-width="1000" data-modal-height="500" data-prev="false" data-next="img-1" alt="First" />
                    </picture>
                </a>
                <a class="cast-image-gallery-thumbnail" data-bs-target="#gallery-modal" data-full="image-1.jpg">
                    <picture>
                        <source data-modal-src="modal-1.avif" data-modal-srcset="modal-1.avif 1000w" data-modal-sizes="100vw" type="image/avif" />
                        <img id="img-1" data-modal-src="modal-1.jpg" data-modal-srcset="modal-1.jpg 1000w" data-modal-sizes="100vw" data-modal-width="1000" data-modal-height="500" data-prev="img-0" data-next="false" alt="Second" />
                    </picture>
                </a>
            </div>
            <div id="gallery-modal" class="modal">
                <div class="modal-body">
                    <a><picture><source /><img /></picture></a>
                </div>
                <div class="modal-footer"></div>
            </div>
        `;

        document.body.appendChild(gallery);
        gallery.connectedCallback();

        const setLoadingStateSpy = vi.spyOn(gallery as any, "setLoadingState");
        const img0 = gallery.querySelector("#img-0") as HTMLElement;
        const img1 = gallery.querySelector("#img-1") as HTMLElement;
        const modalImage = gallery.querySelector("#gallery-modal .modal-body img") as HTMLImageElement;

        Object.defineProperty(modalImage, "complete", { configurable: true, get: () => false });
        Object.defineProperty(modalImage, "naturalWidth", { configurable: true, get: () => 0 });

        img0.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, cancelable: true }));
        img1.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, cancelable: true }));

        const falseCallsBefore = setLoadingStateSpy.mock.calls.filter(([, loading]) => loading === false).length;
        modalImage.dispatchEvent(new dom.window.Event("error"));
        const falseCallsAfter = setLoadingStateSpy.mock.calls.filter(([, loading]) => loading === false).length;

        expect(falseCallsAfter - falseCallsBefore).toBe(1);
    });

    test("gallery applies image aspect ratio to keep modal body stable", () => {
        const gallery = new ImageGalleryBs5();
        gallery.id = "gallery-test";
        gallery.innerHTML = `
            <div class="cast-gallery-container">
                <a class="cast-image-gallery-thumbnail" data-bs-target="#gallery-modal" data-full="full-image.jpg">
                    <picture>
                        <source data-modal-src="modal.avif" data-modal-srcset="modal.avif 1000w" data-modal-sizes="100vw" type="image/avif" />
                        <img
                          id="img-0"
                          data-modal-src="modal.jpg"
                          data-modal-srcset="modal.jpg 1000w"
                          data-modal-sizes="100vw"
                          data-modal-width="1000"
                          data-modal-height="500"
                          data-prev="false"
                          data-next="false"
                          alt="First"
                        />
                    </picture>
                </a>
            </div>
            <div id="gallery-modal" class="modal">
                <div class="modal-body">
                    <a><picture><source /><img /></picture></a>
                </div>
                <div class="modal-footer"></div>
            </div>
        `;

        document.body.appendChild(gallery);
        gallery.connectedCallback();

        const thumbnailLink = gallery.querySelector(".cast-image-gallery-thumbnail") as HTMLElement;
        const modalImage = gallery.querySelector("#gallery-modal .modal-body img") as HTMLImageElement;

        Object.defineProperty(modalImage, "complete", { configurable: true, get: () => false });
        Object.defineProperty(modalImage, "naturalWidth", { configurable: true, get: () => 0 });

        thumbnailLink.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, cancelable: true }));
        expect(modalImage.style.aspectRatio).toBe("1000 / 500");
    });
})
