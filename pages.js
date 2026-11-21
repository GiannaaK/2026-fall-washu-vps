/* =========================================================
   pages.js — shared script for my reading, writing and
   project pages.

   Each page tells this script who it is, with two
   variables in a small <script> right before this file:

     var pageType = "reading";   // "reading", "writing" or "project"
     var pageNumber = 4;         // which one it is

   Uses Week 13 JavaScript Basics: variables, strings,
   arrays, if/else, logical operators, for + while loops,
   Math.random / Math.floor / Math.ceil, functions,
   setTimeout, and DOM elements.
   ========================================================= */


// ---------------------------------------------------------
// 0. MY LISTS (arrays)
//    The titles live here once. The pager, the counters and
//    the random pick are all built from these arrays.
//    When I add Reading 09, I only add one line here.
// ---------------------------------------------------------
const readingTitles = [
  "Why Restaurant Websites…",
  "The New Turing Test",
  "My website is a shifting house…",
  "ENO",
  "The Forbidden Zone",
  "There are No Gardens on the Internet",
  "The Coming Age of Calm Technology",
  "Do Artifacts Have Ethics?"
];

const writingTitles = [
  "Morning Coffee",
  "Digital Camera",
  "Lost in Paris"
];

// pick the right list for this page
var titles = [];
var fileName = "";
var label = "";
var indexLink = "index.html";

if (pageType === "reading") {
  titles = readingTitles;
  fileName = "reading";
  label = "Reading";
  indexLink = "index.html#readings";
} else if (pageType === "writing") {
  titles = writingTitles;
  fileName = "writing";
  label = "Writing";
  indexLink = "index.html#writings";
}

var total = titles.length;

console.log("hello world 123");
if (total > 0) {
  console.log("You're on " + label + " " + pageNumber + " of " + total + ".");
}


// ---------------------------------------------------------
// HELPER FUNCTIONS (D.R.Y. — write it once, use it often)
// ---------------------------------------------------------

// 4 → "04"
function twoDigits(number) {
  if (number < 10) {
    return "0" + number;
  } else {
    return "" + number;
  }
}

// 4 → "reading4.html"
function pageLink(number) {
  return fileName + number + ".html";
}


// ---------------------------------------------------------
// 1. HEARTBEAT
//    The blue "." in the big title breathes every second,
//    in this section's own blue — same as the home page.
// ---------------------------------------------------------
var dot = document.querySelector("h1 em");
var dotIsOn = true;

function breathe() {
  if (dotIsOn === true) {
    dot.classList.add("rest");
    dotIsOn = false;
  } else {
    dot.classList.remove("rest");
    dotIsOn = true;
  }
  setTimeout(breathe, 1000);
}

if (dot !== null) {
  setTimeout(breathe, 1000);
}


// ---------------------------------------------------------
// 2. WORD COUNT + READING TIME
//    A for loop walks through every letter. A new word starts
//    when a letter is not a space AND (it's the first letter
//    OR the letter before it is a space).
// ---------------------------------------------------------
var stats = document.querySelector("#stats");

if (stats !== null) {
  var paragraphs = document.querySelectorAll(".prose p, .reading-body p:not(.lede)");
  var words = 0;

  for (var p = 0; p < paragraphs.length; p++) {
    var text = paragraphs[p].innerHTML;

    for (var i = 0; i < text.length; i++) {
      if (text[i] !== " " && (i === 0 || text[i - 1] === " ")) {
        words++;
      }
    }
  }

  // about 200 words per minute; Math.ceil rounds up so it's never "0 min"
  var minutes = Math.ceil(words / 200);
  stats.innerHTML = words + " words · " + minutes + " min read";
}


// ---------------------------------------------------------
// 3. COUNTERS + PREVIOUS / NEXT, BUILT FROM THE ARRAY
//    No more fixing "04 / 04" by hand on every page.
// ---------------------------------------------------------
if (total > 0) {
  var counter = twoDigits(pageNumber) + " / " + twoDigits(total);

  // top-right of the header bar
  document.querySelector(".bar > :last-child").innerHTML = counter;

  // "Response 04 / 08" on reading pages
  var meta = document.querySelector(".reading-meta div");
  if (meta !== null) {
    meta.innerHTML = '<span class="lbl">Response</span>' + counter;
  }

  // previous link: the first page goes back to the index
  var prev = "";
  if (pageNumber === 1) {
    prev = '<a href="' + indexLink + '">'
         + '<span class="lbl">← Back</span>'
         + '<span class="t">Index</span></a>';
  } else {
    prev = '<a href="' + pageLink(pageNumber - 1) + '">'
         + '<span class="lbl">← Previous — ' + label + ' ' + twoDigits(pageNumber - 1) + '</span>'
         + '<span class="t">' + titles[pageNumber - 2] + '</span></a>';
  }

  // next link: the last page goes back to the index
  var next = "";
  if (pageNumber === total) {
    next = '<a href="' + indexLink + '">'
         + '<span class="lbl">Back to →</span>'
         + '<span class="t">Index</span></a>';
  } else {
    next = '<a href="' + pageLink(pageNumber + 1) + '">'
         + '<span class="lbl">Next — ' + label + ' ' + twoDigits(pageNumber + 1) + ' →</span>'
         + '<span class="t">' + titles[pageNumber] + '</span></a>';
  }

  var pager = document.querySelector("#pager");
  if (pager !== null) {
    pager.innerHTML = prev + next;
  }
}


// ---------------------------------------------------------
// 4. RANDOM PICK
//    Like the dice example in class: keep rolling WHILE
//    we land on the page we're already on.
// ---------------------------------------------------------
var suggest = document.querySelector("#suggest");

if (suggest !== null && total > 1) {
  var pick = pageNumber;

  while (pick === pageNumber) {
    // Math.floor(...) gives 0 to total-1, so + 1 gives 1 to total
    pick = Math.floor(Math.random() * total) + 1;
  }

  console.log("Random pick: " + label + " " + pick);

  suggest.innerHTML = '<a class="suggest" href="' + pageLink(pick) + '">'
                    + '<span class="lbl">↻ Random ' + label + '</span>'
                    + '<span class="t">' + titles[pick - 1] + '</span>'
                    + '<span class="arr">→</span></a>';
}
