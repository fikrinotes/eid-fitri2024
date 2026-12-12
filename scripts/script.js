const $ = id => document.getElementById(id);
const form = $("formulir");
const DRAFT = "kartu-lebaran";

const PAGE_TITLE = document.title;

let presetIndex = 0;
let toastTimer;

// The Hijri year of the coming Idul Fitri (or the current one, until the end of Syawal).
function eidYear() {
    try {
        const parts = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura-nu-latn", { year: "numeric", month: "numeric" })
            .formatToParts(new Date());
        const value = type => parseInt(parts.find(part => part.type === type).value, 10);
        const year = value("year") + (value("month") > 10 ? 1 : 0);
        return year >= 1445 && year < 1500 ? year : 0;
    } catch {
        return 0;
    }
}

function readCard() {
    const clean = text => text.replaceAll("\0", "").trim();
    return {
        to: clean($("nama").value),
        from: clean($("pengirim").value),
        message: clean($("pesan").value) || MESSAGES[presetIndex],
        theme: Number(form.elements.tema.value),
        year: eidYear()
    };
}

function updatePreview() {
    const card = readCard();
    renderCard($("preview"), { ...card, to: card.to || "Nama Penerima" });
    // The page takes the colour of the chosen theme, with the neighbouring themes fanned behind.
    const themeId = step => THEMES[(card.theme + step + THEMES.length) % THEMES.length].id;
    document.body.className = "making theme-" + themeId(0);
    $("fan-left").className = "fan-card theme-" + themeId(-1);
    $("fan-right").className = "fan-card theme-" + themeId(1);
    const text = $("pesan").value;
    $("pesan-count").textContent = text.trim()
        ? text.length + " dari 240 huruf"
        : "Kalau dikosongkan, kartu memakai ucapan yang terlihat di pratinjau.";
}

// Keeps the draft if the phone closes the tab while the user is in another app.
function saveDraft() {
    try {
        sessionStorage.setItem(DRAFT, JSON.stringify({
            to: $("nama").value, from: $("pengirim").value, message: $("pesan").value,
            theme: form.elements.tema.value, presetIndex
        }));
    } catch { /* storage can be blocked; the app works without it */ }
}

function loadDraft() {
    try {
        const draft = JSON.parse(sessionStorage.getItem(DRAFT));
        if (!draft) return;
        $("nama").value = draft.to;
        $("pengirim").value = draft.from;
        $("pesan").value = draft.message;
        if (THEMES[draft.theme]) form.elements.tema.value = draft.theme;
        if (MESSAGES[draft.presetIndex]) presetIndex = draft.presetIndex;
    } catch { /* ignore a draft that cannot be read */ }
}

// Colours the phone's browser bar to match the page.
function updateBrowserColor() {
    const styles = getComputedStyle(document.body);
    document.querySelector('meta[name="theme-color"]').content =
        styles.getPropertyValue(document.body.classList.contains("making") ? "--scene" : "--page").trim() || "#0b4f40";
}

function showNameError(text) {
    $("nama-error").textContent = text;
    $("nama").setAttribute("aria-invalid", String(Boolean(text)));
}

// ---------- Screens ----------
// "#code" shows a card; otherwise the history state says whether to show the form or the link.

const homeUrl = () => location.href.split("#")[0].replace(/\/index\.html$/, location.protocol === "file:" ? "$&" : "/");

function go(state) {
    history.pushState(state, "", homeUrl());
    route();
}

function route() {
    const code = location.hash.slice(1);
    const card = code && CardLink.decode(code);
    const sharing = !code && Boolean(history.state?.share) && Boolean(readCard().to);

    $("create").hidden = Boolean(code);
    $("view").hidden = !card;
    $("broken").hidden = !code || Boolean(card);
    form.hidden = sharing;
    $("share").hidden = !sharing;
    scrollTo(0, 0);

    document.title = card ? "Kartu Lebaran untuk " + card.to : PAGE_TITLE;
    document.body.className = card ? "theme-" + THEMES[card.theme].id : "";

    if (card) {
        renderCard($("card"), card);
        $("card").classList.add("opening");
    } else if (!code) {
        updatePreview();
        if (sharing) showShare(readCard());
    }
    updateBrowserColor();
}

function showShare(card) {
    const link = homeUrl() + "#" + CardLink.encode(card);
    const text = "Ada kartu Lebaran untuk " + card.to + ": ";
    $("share-title").textContent = "Kartu untuk " + card.to + " sudah jadi";
    $("link").value = link;
    $("lihat").href = link;
    $("whatsapp").href = "https://wa.me/?text=" + encodeURIComponent(text + link);
    $("bagikan").hidden = !navigator.share;
    $("bagikan").onclick = () => navigator.share({ text: text.slice(0, -2), url: link }).catch(() => {});
    if (location.protocol === "file:" || /^(localhost|127\.|\[::1\])/.test(location.hostname)) {
        $("share-note").textContent = "Situs ini masih berjalan di komputer Anda, jadi link-nya belum bisa dibuka orang lain. Online-kan dulu situsnya sebelum membagikan kartu.";
    }
    $("share-title").focus({ preventScroll: true });
}

// ---------- Copying ----------

async function copyText(text) {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        // Older browsers and pages without https
        const area = document.createElement("textarea");
        area.value = text;
        area.readOnly = true;
        area.style.cssText = "position:fixed;top:0;opacity:0;font-size:16px";
        document.body.append(area);
        area.select();
        let copied = false;
        try { copied = document.execCommand("copy"); } catch { /* reported below */ }
        area.remove();
        return copied;
    }
}

function toast(text) {
    $("toast").textContent = text;
    $("toast").classList.add("visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $("toast").classList.remove("visible"), 2500);
}

async function onCopy(event) {
    const button = event.currentTarget;
    const copied = await copyText(location.hash ? location.href : $("link").value);
    if (!copied) {
        toast("Link tidak bisa disalin otomatis. Salin secara manual, ya.");
        if (!location.hash) $("link").select();
        return;
    }
    toast("Link tersalin");
    button.textContent = "Tersalin";
    setTimeout(() => { button.textContent = "Salin link"; }, 2500);
}

// ---------- Start ----------

THEMES.forEach((theme, index) => {
    const label = document.createElement("label");
    const radio = Object.assign(document.createElement("input"), {
        type: "radio", name: "tema", value: index, defaultChecked: index === 0
    });
    const picture = document.createElement("span");
    picture.className = "thumb theme-" + theme.id;
    label.append(radio, picture, theme.name);
    $("tema").append(label);
});

form.addEventListener("input", () => {
    if ($("nama").value.trim()) showNameError("");
    updatePreview();
    updateBrowserColor();
    saveDraft();
});

form.addEventListener("submit", event => {
    event.preventDefault();
    if (!readCard().to) {
        showNameError("Isi nama penerima dulu, ya.");
        $("nama").focus();
        return;
    }
    saveDraft();
    go({ share: true });
});

$("ganti-pesan").addEventListener("click", () => {
    if ($("pesan").value.trim()) presetIndex = (presetIndex + 1) % MESSAGES.length;
    $("pesan").value = MESSAGES[presetIndex];
    updatePreview();
    saveDraft();
});

$("link").addEventListener("focus", () => $("link").select());
$("ubah").addEventListener("click", () => go(null));
$("baru").addEventListener("click", () => {
    const sender = $("pengirim").value;
    form.reset();
    $("pengirim").value = sender;
    saveDraft();
    go(null);
    $("nama").focus();
});
document.querySelectorAll("[data-copy]").forEach(button => button.addEventListener("click", onCopy));
document.querySelectorAll("[data-home]").forEach(button => button.addEventListener("click", () => go(null)));

addEventListener("popstate", route);
addEventListener("resize", () => [$("preview"), $("card")].forEach(fitCard));
document.fonts?.addEventListener("loadingdone", () => [$("preview"), $("card")].forEach(fitCard));

loadDraft();
route();
