// Short links without a server: the whole card is compressed into the part after "#".
//
//   code = version, theme, year, message number, checksum (2), compressed text
//
// The compressor predicts each bit from the characters before it, using statistics
// learned from SAMPLE. Typical Lebaran wording therefore takes very little space.
// SAMPLE and the model are part of the format: changing them breaks links that were
// already sent. If they must change, raise VERSION and keep the old ones for old links.
const CardLink = (() => {
    const VERSION = "1";
    const BASE_YEAR = 1445;
    const DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
    const CUSTOM = DIGITS.length - 1; // message number meaning "own text"
    const MAX_BYTES = 2000;
    const ORDERS = 5;

    const SAMPLE = [
        "Budi|Ayah dan Ibu|", "Siti|Keluarga Ahmad|", "Bapak Agus|Dewi|", "Ibu Sri|Rizky|",
        "Nenek|Andi|", "Kakek|Putri|", "Kak Rina|Adik|", "Mas Dimas|Fajar|", "Mbak Nur|Aisyah|",
        "Om Hendra|Tante Wati|", "Muhammad|Abdul Rahman|", "Teman-teman|Yusuf|", "Keluarga Besar|Indah Lestari|",
        "Sahabatku|Bayu Pratama|", "Pak Joko|Eka|", "Bu Lina|Fitri|", "Mama dan Papa|Galih|", "Zahra|Hana|",
        "Selamat Hari Raya Idul Fitri, mohon maaf lahir dan batin ya.|",
        "Selamat Lebaran! Maafkan semua salah dan khilaf kami selama ini.|",
        "Minal aidin wal faizin, mohon maaf lahir dan batin. Semoga kita bertemu lagi dengan Ramadan tahun depan.|",
        "Taqabbalallahu minna wa minkum, shiyamana wa shiyamakum. Semoga amal ibadah kita diterima Allah SWT.|",
        "Semoga sehat selalu, panjang umur, dan dilimpahkan rezeki yang berkah untuk kamu dan keluarga.|",
        "Maaf belum bisa pulang kampung tahun ini. Kangen sekali dengan opor ayam, ketupat, dan rendang buatan Ibu.|",
        "Terima kasih untuk semua kebaikan dan doa yang sudah diberikan kepada saya. Sampai jumpa di rumah nanti!|",
        "Maafin aku kalau ada kata-kata atau perbuatan yang pernah menyakiti hati kamu, baik yang disengaja maupun tidak.|",
        "Semoga kebahagiaan, kedamaian, dan keberkahan selalu menyertai langkah kita bersama di hari yang fitri ini.|",
        "Jangan lupa makan kue nastar yang banyak, dan jangan lupa THR-nya juga ya, hehe.|",
        "Eid Mubarak! Wishing you and your family happiness, peace and blessings on this special day.|",
        "May Allah accept our prayers and fasting. Thank you for everything, love you all.|",
        "عيد مبارك تقبل الله منا ومنكم صالح الأعمال|", "🌙✨🙏❤️😊|"
    ].join("").replaceAll("|", "\0");

    let model;

    // Calls step(probabilityOfOne, counters) for each bit of one byte; step returns the bit.
    function walkByte(history, step) {
        let node = 1;
        while (node < 256) {
            let probability = 0.5;
            const counters = [];
            for (let order = 0; order < ORDERS; order++) {
                const key = order + ":" + history.slice(history.length - order).join() + ":" + node;
                const count = model.get(key);
                counters.push(key);
                if (count) {
                    probability = (count[1] + probability * 0.4) / (count[0] + count[1] + 0.4);
                }
            }
            node = node * 2 + step(probability, counters);
        }
        history.push(node - 256);
        return node - 256;
    }

    const newHistory = () => new Array(ORDERS).fill(0);

    function learn() {
        if (model) return;
        model = new Map();
        const history = newHistory();
        for (const byte of new TextEncoder().encode(SAMPLE)) {
            let position = 7;
            walkByte(history, (_, counters) => {
                const bit = (byte >> position--) & 1;
                for (const key of counters) {
                    if (!model.has(key)) model.set(key, [0, 0]);
                    model.get(key)[bit]++;
                }
                return bit;
            });
        }
    }

    // Arithmetic coder: "low" and "high" narrow around a number that identifies the text.
    function split(low, high, probability) {
        const p = Math.min(65535, Math.max(1, Math.floor(probability * 65536)));
        return low + Math.floor((high - low) * p / 65536);
    }
    const TOP = 2 ** 24;
    const sameTopByte = (a, b) => Math.floor(a / TOP) === Math.floor(b / TOP);

    function compress(text) {
        learn();
        const output = [];
        const history = newHistory();
        let low = 0, high = 2 ** 32 - 1;
        for (const byte of new TextEncoder().encode(text)) {
            let position = 7;
            walkByte(history, probability => {
                const bit = (byte >> position--) & 1;
                const middle = split(low, high, probability);
                if (bit) high = middle; else low = middle + 1;
                while (sameTopByte(low, high)) {
                    output.push(Math.floor(high / TOP));
                    low = (low % TOP) * 256;
                    high = (high % TOP) * 256 + 255;
                }
                return bit;
            });
        }
        // Finish with the shortest number inside [low, high]; missing bytes read as zero.
        for (let size = 0; size <= 4; size++) {
            const unit = 2 ** (32 - 8 * size);
            const value = Math.ceil(low / unit) * unit;
            if (value <= high) {
                for (let i = 0; i < size; i++) output.push(Math.floor(value / 2 ** (24 - 8 * i)) % 256);
                break;
            }
        }
        return output;
    }

    // Reads until `fields` zero-terminated strings have been found.
    function decompress(input, fields) {
        learn();
        const output = [];
        const history = newHistory();
        let next = 0, low = 0, high = 2 ** 32 - 1, value = 0;
        const read = () => next < input.length ? input[next++] : 0;
        for (let i = 0; i < 4; i++) value = value * 256 + read();
        while (fields > 0) {
            const byte = walkByte(history, probability => {
                const middle = split(low, high, probability);
                const bit = value <= middle ? 1 : 0;
                if (bit) high = middle; else low = middle + 1;
                while (sameTopByte(low, high)) {
                    low = (low % TOP) * 256;
                    high = (high % TOP) * 256 + 255;
                    value = (value % TOP) * 256 + read();
                }
                return bit;
            });
            output.push(byte);
            if (byte === 0) fields--;
            if (output.length > MAX_BYTES) return null;
        }
        return new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(output));
    }

    // Letters and digits only, so chat apps never cut the link at a symbol.
    function toDigits(bytes) {
        let number = 1n; // leading 1 keeps zero bytes at the start
        for (const byte of bytes) number = number * 256n + BigInt(byte);
        let text = "";
        for (; number > 0n; number /= 62n) text = DIGITS[Number(number % 62n)] + text;
        return text;
    }
    function fromDigits(text) {
        let number = 0n;
        for (const digit of text) number = number * 62n + BigInt(DIGITS.indexOf(digit));
        const bytes = [];
        for (; number > 1n; number /= 256n) bytes.unshift(Number(number % 256n));
        return bytes;
    }

    // 37 shares no factor with 3844 (62 x 62), so every character counts.
    function checksum(text) {
        let sum = 7;
        for (const byte of new TextEncoder().encode(text)) sum = (sum * 37 + byte) % 3844;
        return DIGITS[Math.floor(sum / 62)] + DIGITS[sum % 62];
    }

    // card: { to, from, message, theme, year }, theme = index in THEMES, year = 0 if unknown
    function encode(card) {
        const preset = MESSAGES.indexOf(card.message);
        const year = card.year ? card.year - BASE_YEAR + 1 : 0;
        const head = VERSION + DIGITS[card.theme] + DIGITS[year] + DIGITS[preset < 0 ? CUSTOM : preset];
        const text = [card.to, card.from].concat(preset < 0 ? card.message : []).join("\0") + "\0";
        return head + checksum(head + text) + toDigits(compress(text));
    }

    // Returns the card, or null if the code is damaged or incomplete.
    function decode(code) {
        if (!/^[0-9A-Za-z]{7,3000}$/.test(code) || code[0] !== VERSION) return null;
        const head = code.slice(0, 4);
        const [theme, year, preset] = [...head.slice(1)].map(digit => DIGITS.indexOf(digit));
        const custom = preset === CUSTOM;
        if (!THEMES[theme] || !(custom || MESSAGES[preset])) return null;
        try {
            const text = decompress(fromDigits(code.slice(6)), custom ? 3 : 2);
            if (text === null || checksum(head + text) !== code.slice(4, 6)) return null;
            const [to, from, message] = text.split("\0");
            return { to, from, theme, year: year && year + BASE_YEAR - 1, message: custom ? message : MESSAGES[preset] };
        } catch {
            return null;
        }
    }

    return { encode, decode };
})();
