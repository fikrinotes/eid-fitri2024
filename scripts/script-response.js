// Draws a card into an element. Used by the live preview and by the recipient's page.
function renderCard(element, card) {
    element.className = "card theme-" + THEMES[card.theme].id;

    const line = (tag, className, text) => {
        const node = document.createElement(tag);
        node.className = className;
        node.textContent = text; // never innerHTML: the text comes from the link
        node.dir = "auto";
        return node;
    };

    const text = document.createElement("div");
    text.className = "card-text";
    const arabic = line("p", "card-arabic", "عيد مبارك");
    arabic.lang = "ar";
    text.append(
        arabic,
        line("h1", "card-heading", "Selamat Idul Fitri,\n" + card.to + "!"),
        line("p", "card-message", card.message)
    );
    if (card.from) text.append(line("p", "card-from", card.from));
    if (card.year) text.append(line("p", "card-year", "1 Syawal " + card.year + " H"));

    const area = document.createElement("div");
    area.className = "card-area";
    area.append(text);
    element.replaceChildren(area);
    fitCard(element);
}

// Shrinks the text until it fits the free space in the artwork.
function fitCard(element) {
    const area = element.firstElementChild;
    if (!area || !area.clientHeight) return;
    let scale = 1;
    do {
        element.style.setProperty("--fit", scale.toFixed(2));
        scale -= 0.04;
    } while (scale > 0.4 && area.firstElementChild.offsetHeight > area.clientHeight);
}
