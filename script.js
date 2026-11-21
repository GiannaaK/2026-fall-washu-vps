/* =========================================================
   script.js — Gianna's VPS FL26 homepage
   Built only with Week 13 "JavaScript Basics":
   console.log, variables, strings + concatenation,
   if/else, arrays, for loops, Math.random, functions,
   setTimeout, and DOM elements (querySelector, innerHTML,
   classList).
   ========================================================= */


// ---------------------------------------------------------
// 0. HELLO, CONSOLE
//    Open DevTools → Console to see these messages.
// ---------------------------------------------------------
var myName = "Gianna";
var course = "VPS FL26";

console.log("hello world 123");
console.log("Hi! This is " + myName + "'s " + course + " homepage.");

/*
  here is a
  multi line
  comment

  const is like var, but for a value that won't be
  replaced later. This array holds my four section
  blues (same as in style.css), light to deep:
  Exercises, Writings, Readings, Projects.
*/

const colors = [
  "#46bde8",   // Exercises
  "#3a9cf0",   // Writings
  "#3f6eee",   // Readings
  "#2b3fc4"    // Projects
];

console.log(colors);

// pick a random color from the array
// Math.random() gives 0 to 0.999…, times colors.length (4) gives 0 to 3.999…,
// and Math.floor rounds down → a whole number from 0 to 3 (a valid index)
const randomIndex = Math.floor(Math.random() * colors.length);
const randomColor = colors[randomIndex];

console.log(randomColor);

// Add a "js" class to <html> so the CSS knows JavaScript is running.
// (If JS ever fails, nothing stays hidden.)
document.querySelector("html").classList.add("js");


// ---------------------------------------------------------
// 1. AUTO-NUMBER THE SECTIONS + COUNT THE ITEMS
//    for loop + querySelectorAll + if + innerHTML
//    Add a new reading to the HTML and the (8) updates itself.
// ---------------------------------------------------------
var blocks = document.querySelectorAll(".block");
var jumpCounts = document.querySelectorAll(".jump small");

for (var i = 0; i < blocks.length; i++) {

  // section number → "01", "02", "03", "04"
  var number = i + 1;
  var label = "" + number;
  if (number < 10) {
    label = "0" + number;
  }
  blocks[i].querySelector(".idx").innerHTML = label;

  // count the rows in this section, then update the matching jump link
  // (the jump links are in the same order as the sections)
  var count = blocks[i].querySelectorAll(".rows li").length;
  if (i < jumpCounts.length) {
    jumpCounts[i].innerHTML = "(" + count + ")";
  }
}


// ---------------------------------------------------------
// 2. TYPEWRITER SUBTITLE
//    A string works like an array of letters: message[0] is "G".
//    The function calls itself with setTimeout, like tick() in class.
// ---------------------------------------------------------
var subtitle = document.querySelector(".subtitle");
var message = subtitle.innerHTML;   // "Gianna's Class Homepage."
var typed = "";
var letter = 0;
var cursor = '<span class="cursor"></span>';

function typeNext() {
  if (letter < message.length) {
    typed = typed + message[letter];
    subtitle.innerHTML = typed + cursor;
    letter++;

    // a little randomness makes the typing feel human
    var wait = 35 + Math.random() * 70;
    setTimeout(typeNext, wait);
  } else {
    // done typing: let the cursor blink a moment, then remove it
    setTimeout(hideCursor, 1600);
  }
}

function hideCursor() {
  subtitle.innerHTML = message;
}

subtitle.innerHTML = cursor;   // start empty, with just the cursor
setTimeout(typeNext, 500);


// ---------------------------------------------------------
// 3. ROWS SLIDE IN ONE BY ONE
//    Same "call yourself again" pattern, one row each time.
// ---------------------------------------------------------
var rows = document.querySelectorAll(".rows li");
var nextRow = 0;

function revealNext() {
  if (nextRow < rows.length) {
    rows[nextRow].classList.add("is-in");
    nextRow++;
    setTimeout(revealNext, 45);
  }
}

setTimeout(revealNext, 300);


// ---------------------------------------------------------
// 4. STANDBY HEARTBEAT
//    Every second: the footer timer counts up, and the blue
//    "." in VPS FL26. breathes like a standby light.
//    Each time it lights back up, it takes the next
//    color from the colors array (and the timer matches).
// ---------------------------------------------------------
var timer = document.querySelector("#timer");
var dot = document.querySelector(".display em");
var minutes = 0;
var seconds = 0;
var dotIsOn = true;
var colorIndex = randomIndex;   // start the cycle at the random color

// every visit, the dot and timer start in a different blue
dot.style["color"] = randomColor;
timer.style["color"] = randomColor;

function tick() {
  // count time
  seconds++;
  if (seconds === 60) {
    seconds = 0;
    minutes++;
  }

  // always show two digits for seconds: 0:07, not 0:7
  var secondsText = "" + seconds;
  if (seconds < 10) {
    secondsText = "0" + seconds;
  }
  timer.innerHTML = minutes + ":" + secondsText;

  // breathe the dot: dim one second, bright the next
  if (dotIsOn === true) {
    dot.classList.add("rest");
    dotIsOn = false;
  } else {
    // move to the next color; after the last one, go back to the first
    colorIndex++;
    if (colorIndex === colors.length) {
      colorIndex = 0;
    }
    dot.style["color"] = colors[colorIndex];
    timer.style["color"] = colors[colorIndex];

    dot.classList.remove("rest");
    dotIsOn = true;
  }

  setTimeout(tick, 1000);   // schedule the next tick
}

setTimeout(tick, 1000);     // start ticking
