/* ============================================================
   Fraction Visualizer
   ------------------------------------------------------------
   Two separate jobs share one picture:

     Show a fraction   one whole cut into equal parts, drawn exactly
                       as typed (6/8 is drawn as 6 of 8).
     Two fractions     add / subtract in one bar over a common
                       denominator; multiply / divide on a grid of
                       columns (first fraction) by rows (second).

   Neither job changes the numbers in the other one's boxes.

   Two fractions are worked out one press at a time, so the teacher
   can stop and ask before each part appears:
     1. shade      the picture, no answer yet
     2. count      the answer as counted, not simplified
     3. simplify   only if there is something to simplify
   Editing any box takes the answer and the picture away.
   ============================================================ */

(function () {
    "use strict";

    /* ---------- limits (keep the picture readable) ---------- */
    var MAX_DENOMINATOR = 100;
    var MAX_CELLS = 900;

    var SIGNS = { add: " + ", sub: " − ", mul: " × ", div: " ÷ " };

    function byId(id) { return document.getElementById(id); }

    /* ---------- elements ---------- */
    var el = {
        fractionForm: byId("fractionForm"),
        numerator: byId("numerator"),
        denominator: byId("denominator"),
        fractionError: byId("fractionError"),
        decimalOut: byId("decimalOut"),
        percentOut: byId("percentOut"),
        simpleOut: byId("simpleOut"),

        calcForm: byId("calcForm"),
        aNum: byId("aNum"),
        aDen: byId("aDen"),
        bNum: byId("bNum"),
        bDen: byId("bDen"),
        operation: byId("operation"),
        calcResult: byId("calcResult"),
        calcButton: byId("calcButton"),
        calcError: byId("calcError"),
        stepLine: byId("stepLine"),

        strips: byId("strips"),
        legend: byId("legend"),
        startOver: byId("startOverButton")
    };

    var problem = null;      /* the two-fraction problem being worked out */
    var pictureIs = "one";   /* which job the picture belongs to: "one" or "two" */

    /* ============================================================
       Fraction math
       ============================================================ */

    function gcd(a, b) {
        a = Math.abs(a);
        b = Math.abs(b);
        while (b) {
            var t = b;
            b = a % b;
            a = t;
        }
        return a || 1;
    }

    /* Move a negative denominator up onto the numerator. */
    function normalize(frac) {
        return frac.d < 0 ? { n: -frac.n, d: -frac.d } : { n: frac.n, d: frac.d };
    }

    function simplify(frac) {
        var by = gcd(frac.n, frac.d);
        return { n: frac.n / by, d: frac.d / by };
    }

    /* A fraction terminates in decimal only if its reduced denominator
       is built from 2s and 5s — used to decide "=" versus "≈". */
    function terminates(frac) {
        var den = simplify(frac).d;
        while (den % 2 === 0) { den /= 2; }
        while (den % 5 === 0) { den /= 5; }
        return den === 1;
    }

    function rounded(value, places) {
        var power = Math.pow(10, places);
        return String(Math.round(value * power) / power).replace("-", "−");
    }

    function decimalText(frac) {
        return (terminates(frac) ? "" : "≈ ") + rounded(frac.n / frac.d, 6);
    }

    function percentText(frac) {
        return (terminates(frac) ? "" : "≈ ") + rounded(frac.n / frac.d * 100, 2) + "%";
    }

    /* ============================================================
       Writing math: stacked fractions, a true minus sign, and whole
       numbers written as whole numbers
       ============================================================ */

    function fractionNode(frac, keepOver1) {
        var node = document.createElement("span");
        node.className = "math-frac";

        if (frac.n < 0) { node.appendChild(document.createTextNode("−")); }
        if (frac.d === 1 && !keepOver1) {
            node.appendChild(document.createTextNode(String(Math.abs(frac.n))));
            return node;
        }

        var stack = document.createElement("span");
        stack.className = "stacked";
        [Math.abs(frac.n), frac.d].forEach(function (value) {
            var part = document.createElement("span");
            part.textContent = value;
            stack.appendChild(part);
        });
        node.appendChild(stack);
        node.setAttribute("role", "img");
        node.setAttribute("aria-label",
            (frac.n < 0 ? "negative " : "") + Math.abs(frac.n) + " over " + frac.d);
        return node;
    }

    /* write(box, "text", {n, d}, "text" …) */
    function write(box) {
        box.textContent = "";
        for (var i = 1; i < arguments.length; i++) {
            var part = arguments[i];
            box.appendChild(typeof part === "string"
                ? document.createTextNode(part) : fractionNode(part));
        }
    }

    /* Parentheses around a negative second fraction: 1/2 + (−1/3) */
    function wrap(frac) {
        return frac.n < 0 ? ["(", frac, ")"] : [frac];
    }

    /* ============================================================
       Reading the boxes
       ============================================================ */

    function readInt(input) {
        var raw = input.value.trim();
        return /^-?\d+$/.test(raw) ? parseInt(raw, 10) : null;
    }

    function mark(input, ok) {
        input.classList.toggle("invalid", !ok);
        input.setAttribute("aria-invalid", ok ? "false" : "true");
    }

    function showError(box, message) {
        box.textContent = message;
        box.hidden = !message;
    }

    /* Returns {n, d}, or null after writing the reason into errorBox. */
    function readFraction(numInput, denInput, errorBox) {
        var n = readInt(numInput);
        var d = readInt(denInput);

        mark(numInput, n !== null);
        mark(denInput, d !== null && d !== 0 && Math.abs(d) <= MAX_DENOMINATOR);

        if (n === null || d === null) {
            showError(errorBox, "Type whole numbers in both boxes.");
        } else if (d === 0) {
            showError(errorBox, "The denominator can't be 0: you can't split something into zero parts.");
        } else if (Math.abs(d) > MAX_DENOMINATOR) {
            showError(errorBox, "Keep the denominator at " + MAX_DENOMINATOR +
                " or less, so the parts stay visible.");
        } else {
            return normalize({ n: n, d: d });
        }
        (n === null ? numInput : denInput).focus();
        return null;
    }

    /* ============================================================
       Drawing
       ============================================================ */

    function resetStage(mode, cols, rows) {
        el.strips.className = "strips mode-" + mode;
        el.strips.style.gridTemplateColumns = "repeat(" + cols + ", 1fr)";
        el.strips.style.gridTemplateRows = "repeat(" + rows + ", 1fr)";
        el.strips.textContent = "";
    }

    function cell(classes, index) {
        var box = document.createElement("div");
        box.className = classes ? "cell " + classes : "cell";
        box.style.setProperty("--i", index);
        return box;
    }

    function outline(className, width, height) {
        var box = document.createElement("div");
        box.className = className;
        box.style.width = width * 100 + "%";
        box.style.height = height * 100 + "%";
        el.strips.appendChild(box);
        return box;
    }

    /* The picture's key. Each item: { swatch, parts: ["text", {n, d} …] } */
    function setLegend(items) {
        el.legend.textContent = "";
        items.forEach(function (item) {
            var row = document.createElement("span");
            row.className = "legend-item";
            if (item.swatch) {
                var swatch = document.createElement("i");
                swatch.className = "swatch " + item.swatch;
                row.appendChild(swatch);
            }
            var words = document.createElement("span");
            write.apply(null, [words].concat(item.parts));
            row.appendChild(words);
            el.legend.appendChild(row);
        });
    }

    /* An uncut whole: what the stage shows while boxes are being edited. */
    function drawBlank() {
        resetStage("bar", 1, 1);
        el.strips.appendChild(cell("", 0));
        setLegend([{ parts: ["One whole"] }]);
    }

    /* How many cells a bar drawing would need — checked before drawing
       so a huge common denominator never wipes out the picture. */
    function barCells(den, total) {
        return Math.max(1, Math.ceil(total / den)) * den;
    }

    /* One whole cut into `den` parts, filled by a list of coloured runs.
       Runs that spill past one whole wrap onto a second row, so improper
       answers like 5/4 still read honestly. */
    function drawBar(den, runs) {
        var total = 0;
        runs.forEach(function (run) { total += run.count; });
        var cells = barCells(den, total);

        resetStage("bar", den, cells / den);

        var stage = document.createDocumentFragment();
        var index = 0;
        runs.forEach(function (run) {
            for (var i = 0; i < run.count; i++) {
                stage.appendChild(cell(run.klass + (i === 0 && index > 0 ? " run-start" : ""), index));
                index += 1;
            }
        });
        for (; index < cells; index++) { stage.appendChild(cell("", index)); }
        el.strips.appendChild(stage);
    }

    /* `cols` columns (the first fraction) by `rows` rows (the second).
       An improper fraction needs more columns or rows than the whole has,
       so the grid grows past one whole and the whole is outlined. */
    function drawGrid(p) {
        resetStage("grid", p.allCols, p.allRows);
        var stage = document.createDocumentFragment();
        for (var r = 0; r < p.allRows; r++) {
            for (var c = 0; c < p.allCols; c++) {
                var klass = (c < p.litCols ? "col " : "") + (r < p.litRows ? "row" : "");
                stage.appendChild(cell(klass.trim(), r * p.allCols + c));
            }
        }
        el.strips.appendChild(stage);

        if (p.allCols > p.cols || p.allRows > p.rows) {
            outline("whole-box", p.cols / p.allCols, p.rows / p.allRows);
        }
    }

    /* ============================================================
       Job 1 — show one fraction, exactly as typed
       ============================================================ */

    function setReadout(frac) {
        el.decimalOut.textContent = decimalText(frac);
        el.percentOut.textContent = percentText(frac);
        write(el.simpleOut, simplify(frac));
    }

    function showOne(frac) {
        var size = Math.abs(frac.n);
        setReadout(frac);

        if (barCells(frac.d, size) > MAX_CELLS) {
            showError(el.fractionError, "That is too many parts to draw. Try a smaller fraction.");
            return;
        }

        pictureIs = "one";
        clearProblem();
        drawBar(frac.d, [{ count: size, klass: "fill-a" }]);

        var words = size + " of " + frac.d + " equal parts";
        if (size === frac.d) { words += ", one whole"; }
        else if (size > frac.d) { words = size + " parts. Each row is one whole"; }
        if (frac.n < 0) { words += ". The picture shows the size, not the sign"; }
        setLegend([{ swatch: "sw-a", parts: [words] }]);
    }

    el.fractionForm.addEventListener("submit", function (event) {
        event.preventDefault();
        showError(el.fractionError, "");
        var frac = readFraction(el.numerator, el.denominator, el.fractionError);
        if (frac) { showOne(frac); }
    });

    /* ============================================================
       Job 2 — two fractions, one press at a time
       ============================================================ */

    /* Works everything out first; the presses only decide what is shown. */
    function setUp(a, b, op) {
        var p = { a: a, b: b, op: op };

        if (op === "add" || op === "sub") {
            p.den = a.d * b.d;
            p.first = a.n * b.d;
            p.second = b.n * a.d;                       /* second fraction, common units */
            p.change = op === "add" ? p.second : -p.second;
            p.answer = { n: p.first + p.change, d: p.den };
            p.rewrite = [a, SIGNS[op]].concat(wrap(b),
                [" = ", { n: p.first, d: p.den }, SIGNS[op]], wrap({ n: p.second, d: p.den }));
            p.fits = barCells(p.den, Math.max(p.first, p.first + p.change, -p.change)) <= MAX_CELLS;
            return p;
        }

        /* dividing is multiplying by the flip */
        var by = op === "div" ? normalize({ n: b.d, d: b.n }) : b;
        p.by = by;
        p.cols = a.d;
        p.rows = by.d;
        p.litCols = a.n;
        p.litRows = Math.abs(by.n);
        p.allCols = Math.max(p.cols, p.litCols);
        p.allRows = Math.max(p.rows, p.litRows);
        p.answer = { n: a.n * by.n, d: a.d * by.d };
        p.rewrite = op === "div"
            ? [a, " ÷ "].concat(wrap(b), [" = ", a, " × "], wrap(by))
            : [p.cols + " × " + p.rows + " = " + p.cols * p.rows + " equal boxes in one whole"];
        p.fits = p.allCols * p.allRows <= MAX_CELLS;
        return p;
    }

    function drawProblem(p, counted) {
        if (p.op === "mul" || p.op === "div") {
            drawGrid(p);
            var items = [
                { swatch: "sw-a", parts: [p.a, " of the columns"] },
                { swatch: "sw-b", parts: [{ n: p.litRows, d: p.rows }, " of the rows"] }
            ];
            if (counted) {
                var size = { n: Math.abs(p.answer.n), d: p.answer.d };
                if (size.n > 0) {
                    var box = outline("share-box", p.litCols / p.allCols, p.litRows / p.allRows);
                    var tag = document.createElement("span");
                    tag.className = "share-tag";
                    write(tag, size);
                    box.appendChild(tag);
                }
                items.push({ swatch: "sw-both", parts: [size, " shaded twice"] });
            }
            if (p.allCols > p.cols || p.allRows > p.rows) {
                items.push({ swatch: "sw-whole", parts: ["one whole"] });
            }
            setLegend(items);
            return;
        }

        if (p.change >= 0) {
            drawBar(p.den, [
                { count: p.first, klass: "fill-a" },
                { count: p.change, klass: "fill-b" }
            ]);
            setLegend([
                { swatch: "sw-a", parts: ["start with ", { n: p.first, d: p.den }] },
                { swatch: "sw-b", parts: ["add ", { n: p.change, d: p.den }] }
            ]);
            return;
        }

        /* taking away: what leaves turns red; anything past zero is hollow */
        var away = -p.change;
        var past = Math.max(away - p.first, 0);
        drawBar(p.den, [
            { count: Math.max(p.first - away, 0), klass: "fill-a" },
            { count: Math.min(away, p.first), klass: "fill-remove" },
            { count: past, klass: "fill-short" }
        ]);
        setLegend([
            { swatch: "sw-a", parts: ["start with ", { n: p.first, d: p.den }] },
            { swatch: "sw-remove", parts: ["take away ", { n: away, d: p.den }] }
        ].concat(past ? [{ swatch: "sw-short", parts: ["past zero"] }] : []));
    }

    var BUTTON_WORDS = { shade: "Show it", count: "Show the answer", simplify: "Simplify" };

    function setNext(next) {
        el.calcButton.dataset.next = next;
        el.calcButton.textContent = BUTTON_WORDS[next];
    }

    /* Takes the answer away. The question mark is always true. */
    function clearProblem() {
        problem = null;
        el.calcResult.textContent = "?";
        el.stepLine.textContent = "";
        showError(el.calcError, "");
        setNext("shade");
    }

    function readProblem() {
        var a = readFraction(el.aNum, el.aDen, el.calcError);
        if (!a) { return null; }
        if (a.n < 0) {
            mark(el.aNum, false);
            showError(el.calcError, "This picture starts at 0, so the first fraction can't be negative.");
            el.aNum.focus();
            return null;
        }
        var b = readFraction(el.bNum, el.bDen, el.calcError);
        if (!b) { return null; }
        if (el.operation.value === "div" && b.n === 0) {
            mark(el.bNum, false);
            showError(el.calcError, "You can't divide by a fraction that equals 0.");
            el.bNum.focus();
            return null;
        }
        return setUp(a, b, el.operation.value);
    }

    el.calcForm.addEventListener("submit", function (event) {
        event.preventDefault();
        showError(el.calcError, "");
        var next = el.calcButton.dataset.next;

        if (next === "shade") {
            clearProblem();
            problem = readProblem();
            pictureIs = "two";
            if (!problem) { drawBlank(); return; }

            if (problem.fits) {
                drawProblem(problem, false);
            } else {
                drawBlank();
                showError(el.calcError, "That picture needs too many parts to draw. The answer still works.");
            }
            write.apply(null, [el.stepLine].concat(problem.rewrite));
            setNext("count");
            return;
        }

        var answer = problem.answer;
        var tidy = simplify(answer);

        if (next === "count") {
            if (problem.fits) { drawProblem(problem, true); }
            write(el.calcResult, answer);
            var same = tidy.d === answer.d;
            if (answer.n < 0 && (problem.op === "mul" || problem.op === "div")) {
                write(el.stepLine, "The answer is negative. The picture shows its size.");
            }
            setNext(same ? "shade" : "simplify");
            return;
        }

        write(el.calcResult, answer, " = ", tidy);
        setNext("shade");
    });

    /* ============================================================
       Editing a box
       ============================================================ */

    [el.numerator, el.denominator].forEach(function (input) {
        input.addEventListener("input", function () {
            mark(input, true);
            showError(el.fractionError, "");
        });
    });

    [el.aNum, el.aDen, el.bNum, el.bDen, el.operation].forEach(function (input) {
        input.addEventListener("input", function () {
            [el.aNum, el.aDen, el.bNum, el.bDen].forEach(function (box) { mark(box, true); });
            clearProblem();
            if (pictureIs === "two") { drawBlank(); }
        });
    });

    /* ---------- first paint, and Start over ---------- */

    function start() {
        el.fractionForm.reset();
        el.calcForm.reset();
        [el.numerator, el.denominator, el.aNum, el.aDen, el.bNum, el.bDen]
            .forEach(function (box) { mark(box, true); });
        showError(el.fractionError, "");
        clearProblem();
        showOne({ n: 3, d: 4 });
    }

    el.startOver.addEventListener("click", start);
    start();
}());
