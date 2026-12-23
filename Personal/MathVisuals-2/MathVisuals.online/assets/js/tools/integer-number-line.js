/* ============================================================
   Number Line — shared behaviour for the vertical and horizontal pages.

   The running value is unlimited; only the drawing is clamped to the
   scale. The bar always spans from the low end (-20) to the current
   value, and is black at or above zero, red below it.

   After every move the drawing keeps three things until the next one:
   a dashed line where the bar was, an arrow with the size of the move,
   and the bar where it is now.
   ============================================================ */

'use strict';

var MIN_VALUE = -20;
var MAX_VALUE = 20;
var SPAN = MAX_VALUE - MIN_VALUE;

/* A step is { operation, entered, before, after }. `states` keeps every
   list of steps so far, so Undo can also take back "Start over". */
var steps = [];
var states = [];

/* ---------- elements (each page has one of the two gauges) ---------- */
function byId(id) { return document.getElementById(id); }

var valueText = byId('currentValue');
var rangeNote = byId('rangeNote');
var historyList = byId('historyList');
var undoButton = byId('undoButton');
var startOverButton = byId('startOverButton');
var moveStatus = byId('moveStatus');

/* ============================================================
   Helpers
   ============================================================ */

/* Drops the dust that decimals leave behind (0.1 + 0.2). */
function clean(number) { return Math.round(number * 1e6) / 1e6; }

/* Real minus sign for anything shown on screen. */
function pretty(number) { return String(clean(number)).replace('-', '−'); }

/* Parentheses only around a negative: 0 + 3, but 3 − (−2). */
function term(number) {
  return number < 0 ? '(' + pretty(number) + ')' : pretty(number);
}

/* Signed size of a move: +2 or −8. */
function signed(number) { return (number > 0 ? '+' : '') + pretty(number); }

function currentValue() {
  return steps.length ? steps[steps.length - 1].after : 0;
}

/* Where a value sits on the scale, 0 (low end) to 100 (high end). */
function percentOf(value) {
  var drawn = Math.max(MIN_VALUE, Math.min(MAX_VALUE, value));
  return ((drawn - MIN_VALUE) / SPAN) * 100;
}

/* ============================================================
   Building the scale: a tick for every whole number from -20 to
   +20, a number at every fifth one
   ============================================================ */

function buildScale(container, isVertical) {
  if (!container) { return; }

  for (var value = MIN_VALUE; value <= MAX_VALUE; value++) {
    var isMajor = value % 5 === 0;
    var tick = document.createElement('span');
    tick.className = 'tick' + (isMajor ? ' is-major' : '');

    var line = document.createElement('span');
    line.className = 'tick-line';
    tick.appendChild(line);

    if (isMajor) {
      var number = document.createElement('span');
      number.className = 'tick-num';
      number.textContent = pretty(value);
      /* vertical: number left of the line; horizontal: under it */
      if (isVertical) { tick.insertBefore(number, line); } else { tick.appendChild(number); }
    }

    if (isVertical) {
      tick.style.top = 100 - percentOf(value) + '%';
    } else {
      tick.style.left = percentOf(value) + '%';
    }

    container.appendChild(tick);
  }
}

/* ============================================================
   Drawing the current value and the last move
   ============================================================ */

function drawMarks(container, isVertical) {
  if (!container) { return; }
  container.textContent = '';
  var last = steps[steps.length - 1];
  if (!last) { return; }

  var from = percentOf(last.before);
  var to = percentOf(last.after);

  var was = document.createElement('i');
  was.className = 'was';
  was.style[isVertical ? 'bottom' : 'left'] = from + '%';
  container.appendChild(was);

  if (from === to) { return; }   /* added 0, or both ends are off the scale */

  var jump = document.createElement('i');
  jump.className = 'jump ' + (to > from ? 'is-more' : 'is-less');
  jump.style[isVertical ? 'bottom' : 'left'] = Math.min(from, to) + '%';
  jump.style[isVertical ? 'height' : 'width'] = Math.abs(to - from) + '%';

  var size = document.createElement('b');
  size.textContent = signed(last.after - last.before);
  jump.appendChild(size);
  container.appendChild(jump);
}

function drawBar(bar, isVertical) {
  if (!bar) { return; }
  bar.style[isVertical ? 'height' : 'width'] = percentOf(currentValue()) + '%';
  bar.classList.toggle('is-negative', currentValue() < 0);
}

function drawHistory() {
  historyList.textContent = '';

  if (!steps.length) {
    var empty = document.createElement('li');
    empty.className = 'history-empty';
    empty.textContent = 'Each move is written here as an equation.';
    historyList.appendChild(empty);
    return;
  }

  steps.forEach(function (step) {
    var item = document.createElement('li');
    item.className = 'history-item';

    /* e.g.  3 − (−2) = 5   — breaks only before the equals sign */
    var question = document.createElement('span');
    question.textContent = pretty(step.before) +
      (step.operation === 'add' ? ' + ' : ' − ') + term(step.entered);

    var answer = document.createElement('span');
    answer.textContent = '= ';
    var result = document.createElement('strong');
    result.className = 'history-result' + (step.after < 0 ? ' is-negative' : '');
    result.textContent = pretty(step.after);
    answer.appendChild(result);

    item.appendChild(question);
    item.appendChild(document.createTextNode(' '));
    item.appendChild(answer);
    historyList.prepend(item);      /* newest first */
  });
  historyList.scrollTop = 0;
}

function render() {
  var value = currentValue();

  drawBar(byId('verticalFill'), true);
  drawBar(byId('horizontalFill'), false);
  drawMarks(byId('verticalMarks'), true);
  drawMarks(byId('horizontalMarks'), false);
  drawHistory();

  valueText.textContent = pretty(value);
  valueText.classList.toggle('is-negative', value < 0);

  rangeNote.textContent = value > MAX_VALUE ? 'Past the end of this scale. The bar stops at 20.'
    : value < MIN_VALUE ? 'Past the end of this scale. The bar stops at −20.' : '';

  undoButton.setAttribute('aria-disabled', states.length ? 'false' : 'true');
  startOverButton.setAttribute('aria-disabled', steps.length ? 'false' : 'true');
}

/* ============================================================
   Operations
   ============================================================ */

function goTo(newSteps) {
  states.push(steps);
  steps = newSteps;
  render();
}

function wireForm(operation, form, input, error) {
  function showError(message) {
    error.textContent = message;
    error.hidden = !message;
    input.setAttribute('aria-invalid', message ? 'true' : 'false');
  }

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    var entered = Number(input.value);

    if (input.value.trim() === '' || !Number.isFinite(entered)) {
      showError('Type a number first.');
      input.focus();
      return;
    }
    showError('');

    /* subtracting a negative adds, adding a negative subtracts */
    var before = currentValue();
    var after = clean(operation === 'add' ? before + entered : before - entered);
    goTo(steps.concat({ operation: operation, entered: entered, before: before, after: after }));
    moveStatus.textContent = historyList.firstChild.textContent;

    input.value = '';
    input.focus();
  });

  input.addEventListener('input', function () { showError(''); });
}

wireForm('add', byId('addForm'), byId('addInput'), byId('addError'));
wireForm('subtract', byId('subtractForm'), byId('subtractInput'), byId('subtractError'));

undoButton.addEventListener('click', function () {
  if (!states.length) { return; }
  steps = states.pop();
  render();
  moveStatus.textContent = 'Back to ' + pretty(currentValue());
});

startOverButton.addEventListener('click', function () {
  if (!steps.length) { return; }
  goTo([]);
  moveStatus.textContent = 'Back to 0';
});

/* ---------- start ---------- */
buildScale(byId('verticalScale'), true);
buildScale(byId('horizontalScale'), false);
render();
