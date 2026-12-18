"use strict";

const $ = id => document.getElementById(id);
const letters = "ABCD";
const papers = [...builtInPapers, ...read("uploads", [])];
const combinations = read("combinations", []);
const attempts = new Map();
let paper, questions, sections, attempt;

function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem("paperprep:" + key)) ?? fallback;
  } catch {
    $("storageWarning").hidden = false;
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem("paperprep:" + key, JSON.stringify(value));
  } catch {
    $("storageWarning").hidden = false;
  }
}

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function button(text, className, action) {
  const node = element("button", text, className);
  node.type = "button";
  node.onclick = action;
  return node;
}

function showDialog(title, contents, actions = []) {
  $("popupTitle").textContent = title;
  $("popupContent").replaceChildren(...contents);
  $("popupActions").replaceChildren(...actions);
  if (!$("popup").open) $("popup").showModal();
}

function closeDialog() {
  $("popup").close();
}

$("closePopup").onclick = closeDialog;

function setTheme(dark) {
  document.documentElement.classList.toggle("dark", dark);
  $("theme").setAttribute("aria-pressed", dark);
  $("theme").querySelector("use").setAttribute("href", dark ? "#sun" : "#moon");
}

setTheme(read("dark", false));
$("theme").onclick = () => {
  const dark = !document.documentElement.classList.contains("dark");
  setTheme(dark);
  write("dark", dark);
};

function save() {
  attempts.set(paper.id, attempt);
  write(paper.id, attempt);
}

function savedAttempt(item) {
  return attempts.get(item.id) || read(item.id, null);
}

function freshAttempt() {
  return {
    index: 0,
    answers: Array(questions.length).fill(null),
    marked: Array(questions.length).fill(false),
    remaining: paper.minutes * 60000,
    deadline: null,
    submitted: false,
    timedOut: false,
  };
}

function pauseCurrentPaper() {
  if (!attempt || attempt.submitted) return;
  stopClock();
  save();
}

function openPaper(selected, restart = false) {
  closeDialog();
  pauseCurrentPaper();
  paper = selected;
  $("picker").hidden = true;
  $("intro").hidden = false;
  $("library").hidden = false;
  questions = [];
  sections = paper.sections.map(section => {
    const start = questions.length;
    questions.push(...section.questions);
    return { ...section, start, end: questions.length };
  });
  attempt = restart ? freshAttempt() : savedAttempt(paper);
  if (attempt?.answers?.length !== questions.length) attempt = freshAttempt();

  $("title").textContent = paper.title;
  $("subtitle").textContent = paper.subtitle;
  $("duration").textContent = paper.minutes ? paper.minutes + " minutes" : "Untimed";
  $("count").textContent = questions.length + (questions.length === 1 ? " MCQ" : " MCQs");
  document.title = paper.title + " · PaperPrep";
  window.scrollTo(0, 0);
  if (attempt.submitted) {
    showResults();
    return;
  }

  $("exam").hidden = false;
  $("results").hidden = true;
  $("retake").hidden = true;
  $("timer").hidden = !paper.minutes;
  $("review").replaceChildren();
  $("exam").classList.toggle("combined", !!paper.members);
  $("sections").replaceChildren();
  $("mobileSections").replaceChildren();
  sections.forEach(section => {
    const tab = button(section.name, "tab", () => goTo(section.start));
    tab.append(element("span", section.questions.length));
    $("sections").append(tab);
    $("mobileSections").add(new Option(section.name + " (" + section.questions.length + ")", section.start));
  });
  renderQuestion();
  startClock();
}

function formatTime(ms) {
  const s = Math.ceil(ms / 1000);
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60]
    .map(n => String(n).padStart(2, "0")).join(":");
}

function startClock() {
  if (paper.minutes) attempt.deadline ??= Date.now() + attempt.remaining;
  save();
  tick();
}

function stopClock() {
  if (attempt.deadline) {
    attempt.remaining = Math.max(0, attempt.deadline - Date.now());
    attempt.deadline = null;
  }
}

function tick() {
  if (!attempt?.deadline) return;
  const left = attempt.deadline - Date.now();
  if (left <= 0) {
    finish(true);
    return;
  }
  $("time").textContent = formatTime(left);
  $("timer").classList.toggle("urgent", left <= 300000);
}

// Check the actual deadline even if the browser suspended the background tab.
function canEdit() {
  tick();
  return !attempt.submitted;
}

$("pauseButton").onclick = () => {
  if (!canEdit()) return;
  stopClock();
  save();
  showDialog("Test paused", [
    element("p", formatTime(attempt.remaining) + " remaining. Resume when you’re ready."),
  ], [button("Resume test", "primary", closeDialog)]);
  $("popup").classList.add("paused");
};

$("popup").onclose = () => {
  if ($("popup").classList.contains("paused")) {
    $("popup").classList.remove("paused");
    startClock();
  }
};

function currentSection() {
  return sections.find(section => attempt.index < section.end);
}

function goTo(index) {
  if (!canEdit() || index < 0 || index >= questions.length) return;
  attempt.index = index;
  renderQuestion();
  save();
  if ($("questionCard").getBoundingClientRect().top < 0) {
    $("questionCard").scrollIntoView({ block: "start" });
  }
}

function renderQuestion() {
  const i = attempt.index;
  const q = questions[i];
  const section = currentSection();
  $("number").textContent = "Question " + (i + 1);
  $("total").textContent = "of " + questions.length;
  $("passage").hidden = !q.passage;
  $("passage").textContent = q.passage || "";
  $("prompt").textContent = q.text;
  $("urdu").hidden = !q.urdu;
  $("urdu").textContent = q.urdu || "";
  $("options").replaceChildren();
  q.options.forEach((text, n) => {
    const choice = button(null, "choice", () => answer(letters[n]));
    choice.append(element("span", letters[n], "letter"), element("span", text), element("i"));
    $("options").append(choice);
  });
  $("previous").disabled = i === 0;
  $("next").querySelector("span").textContent = i === questions.length - 1 ? "Finish" : "Next";

  $("mobileSections").value = section.start;
  sections.forEach((item, index) => {
    $("sections").children[index].setAttribute("aria-current", item === section);
  });
  $("subject").textContent = section.name;
  $("range").textContent = (section.start + 1) + " – " + section.end;
  $("numbers").replaceChildren();
  $("numbers").classList.toggle("dense", section.questions.length > 20);
  for (let n = section.start; n < section.end; n++) {
    $("numbers").append(button(n + 1, "jump", () => goTo(n)));
  }
  updateProgress();
}

function updateProgress() {
  const { index, answers, marked } = attempt;
  const count = answers.filter(Boolean).length;
  $("answered").textContent = count + " of " + questions.length + " answered";
  $("progress").max = questions.length;
  $("progress").value = count;
  $("percent").textContent = Math.round(100 * count / questions.length) + "%";
  $("clear").hidden = !answers[index];
  $("mark").setAttribute("aria-pressed", marked[index]);
  $("mark").querySelector("span").textContent = marked[index] ? "Marked for review" : "Mark for review";

  Array.from($("options").children).forEach((choice, i) => {
    choice.setAttribute("aria-pressed", letters[i] === answers[index]);
  });
  const start = currentSection().start;
  Array.from($("numbers").children).forEach((node, offset) => {
    const i = start + offset;
    node.classList.toggle("current", index === i);
    node.classList.toggle("answered", !!answers[i]);
    node.classList.toggle("marked", marked[i]);
    node.setAttribute("aria-current", index === i);
    const status = answers[i] ? "answered" : "unanswered";
    node.title = "Question " + (i + 1) + ", " + status + (marked[i] ? ", marked" : "");
    node.setAttribute("aria-label", node.title);
  });
}

function answer(letter) {
  if (!canEdit()) return;
  attempt.answers[attempt.index] = letter;
  updateProgress();
  save();
}

$("clear").onclick = () => answer(null);
$("mark").onclick = () => {
  if (!canEdit()) return;
  const i = attempt.index;
  attempt.marked[i] = !attempt.marked[i];
  updateProgress();
  save();
};
$("previous").onclick = () => goTo(attempt.index - 1);
$("next").onclick = () => {
  if (attempt.index === questions.length - 1) confirmSubmit();
  else goTo(attempt.index + 1);
};
$("mobileSections").onchange = event => goTo(Number(event.target.value));

document.addEventListener("keydown", event => {
  if (!attempt || event.altKey || event.ctrlKey || event.metaKey || event.repeat || $("popup").open ||
      attempt.submitted || event.target.tagName === "SELECT") return;
  const key = event.key.toUpperCase();
  if (/^[A-D]$/.test(key)) answer(key);
  else if (key === "F") $("mark").click();
  else if (key === "ARROWRIGHT") goTo(attempt.index + 1);
  else if (key === "ARROWLEFT") goTo(attempt.index - 1);
  else return;
  event.preventDefault();
});

function confirmSubmit() {
  if (!canEdit()) return;
  const skipped = attempt.answers.filter(value => !value).length;
  const marked = attempt.marked.filter(Boolean).length;
  const contents = [
    element("p", (questions.length - skipped) + " answered · " + skipped + " skipped · " + marked + " marked for review"),
    element("p", "Submitting locks your answers and shows your score. You can retake the paper afterwards."),
  ];
  if (marked) {
    const jump = element("select");
    jump.setAttribute("aria-label", "Review a marked question");
    jump.add(new Option("Review a marked question…", ""));
    attempt.marked.forEach((flag, i) => {
      if (flag) jump.add(new Option("Q" + (i + 1) + " · " + questions[i].text.slice(0, 55), i));
    });
    jump.onchange = () => {
      if (jump.value === "") return;
      closeDialog();
      goTo(Number(jump.value));
    };
    contents.push(jump);
  }
  const actions = [button("Keep working", "outline", closeDialog)];
  if (skipped) {
    actions.push(button("First skipped", "plain link", () => {
      closeDialog();
      goTo(attempt.answers.indexOf(null));
    }));
  }
  actions.push(button("Submit paper", "primary", () => finish(false)));
  showDialog("Submit paper?", contents, actions);
}

$("submit").onclick = confirmSubmit;

function finish(timedOut) {
  stopClock();
  attempt.timedOut = timedOut || (paper.minutes > 0 && attempt.remaining === 0);
  attempt.submitted = true;
  save();
  showResults();
}

function showResults() {
  closeDialog();
  $("exam").hidden = true;
  $("timer").hidden = true;
  $("retake").hidden = false;
  $("typeAfter").hidden = !(paper.isMock || paper.id === "psca-2026");
  $("results").hidden = false;
  renderResults();
  $("score").focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function statusOf(index) {
  const selected = attempt.answers[index];
  if (!selected) return "skipped";
  return selected === questions[index].answer ? "right" : "wrong";
}

function renderResults() {
  const states = questions.map((_, i) => statusOf(i));
  const right = states.filter(status => status === "right").length;
  const wrong = states.filter(status => status === "wrong").length;
  const percent = Math.round(100 * right / questions.length);
  $("score").textContent = "Your score  " + right + " / " + questions.length + "  (" + percent + "%)";
  const summary = [right + " correct", wrong + " wrong", (questions.length - right - wrong) + " skipped"];
  if (paper.minutes) summary.push(formatTime(paper.minutes * 60000 - attempt.remaining) + " used");
  if (attempt.timedOut) summary.unshift("Time expired");
  $("resultInfo").textContent = summary.join("  ·  ");
  $("filter").value = "all";
  $("filterSubject").replaceChildren(new Option("All sections", "all"));
  $("breakdown").replaceChildren();
  sections.forEach((section, n) => {
    const count = states.slice(section.start, section.end).filter(s => s === "right").length;
    const item = button(section.name, "outline", () => {
      $("filterSubject").value = n;
      $("filter").value = "all";
      renderReview();
      document.querySelector(".review-head").scrollIntoView();
    });
    item.append(element("strong", count + "/" + section.questions.length));
    $("breakdown").append(item);
    $("filterSubject").add(new Option(section.name, n));
  });
  renderReview();
}

function renderReview() {
  const section = sections[$("filterSubject").value];
  const filter = $("filter").value;
  const fragment = document.createDocumentFragment();
  questions.forEach((q, i) => {
    if (section && (i < section.start || i >= section.end)) return;
    const status = statusOf(i);
    if (filter === "marked" && !attempt.marked[i]) return;
    if (filter === "missed" && status === "right") return;
    if (!["all", "missed", "marked", status].includes(filter)) return;

    const article = element("article", null, "card review-item");
    const head = element("div", null, "row");
    const label = { right: "Correct", wrong: "Wrong", skipped: "Skipped" }[status];
    head.append(element("strong", "Question " + (i + 1) + (attempt.marked[i] ? " · Marked" : "")),
      element("span", label, "badge " + status));
    article.append(head);
    if (q.passage) article.append(element("p", q.passage, "passage"));
    article.append(element("h3", q.text));
    if (q.urdu) article.append(urduLine(q.urdu));
    const selected = attempt.answers[i];
    const option = letter => letter + ". " + q.options[letters.indexOf(letter)];
    if (status === "wrong") article.append(element("p", "Your answer — " + option(selected), "wrong"));
    const caption = status === "right" ? "Your answer ✓ " : "Correct answer — ";
    article.append(element("p", caption + option(q.answer), "right"));
    if (q.explanation) article.append(element("p", q.explanation));
    if (q.urduExplanation) article.append(urduLine(q.urduExplanation));
    const sourcePage = sections.find(item => i < item.end);
    if (q.reference || sourcePage.sourceUrl) {
      const [caption, url] = q.reference || ["TestPoint · " + sourcePage.name + " · Q" + q.source, sourcePage.sourceUrl];
      const link = element("a", caption, "link");
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      const citation = element("small");
      citation.append(link);
      article.append(citation);
    } else if (q.source !== undefined) {
      let origin = q.source ? "TestPoint · Q" + q.source : "Additional IT practice";
      if (q.source === 100) origin += " · Practice options added";
      article.append(element("small", origin));
    }
    fragment.append(article);
  });
  if (!fragment.childElementCount) fragment.append(element("p", "No questions match these filters.", "card empty"));
  $("review").replaceChildren(fragment);
}

function urduLine(text) {
  const line = element("p", text);
  line.lang = "ur";
  line.dir = "rtl";
  return line;
}

$("filter").onchange = renderReview;
$("filterSubject").onchange = renderReview;
$("retake").onclick = () => showDialog("Retake paper?", [
  element("p", "Starting a new attempt will replace this result and clear your answers."),
], [
  button("Cancel", "outline", closeDialog),
  button("Start again", "primary", () => openPaper(paper, true)),
]);

$("pattern").onclick = () => {
  const rows = sections.map(section => {
    const row = element("div", null, "row pattern-row");
    const number = section.questions.length;
    row.append(element("span", section.name), element("strong", number + " MCQs"));
    return row;
  });
  rows.push(element("p", "Each correct answer earns one point. Wrong and skipped answers score zero."));
  if (paper.isMock) {
    rows.push(element("p", "Original English practice questions based on the December 2026 syllabus. The 120 minutes cover the MCQs. Typing carries 30 separate marks in the published pattern."));
    const link = element("a", "NTS December 2026 content weightages (PDF)", "link");
    link.href = "https://nts.org.pk/Test&Products/Announced/11_26/PSCA_Dec2026_Online/ContentWeightagesPSCA2026.pdf";
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    rows.push(link);
  }
  if (paper.id === "psca-2024-12-22") {
    rows.push(element("p", "The 56 questions follow TestPoint’s six pages in order. Wording has been adapted for bilingual practice. Scoring follows the published key. See the notes on questions 23 and 43 after submitting."));
  }
  if (paper.id === "psca-2026") {
    rows.push(element("p", "The typing test carries 30 separate marks. This practice score covers the 100 MCQs only."));
    rows.push(element("p", "Adapted from the TestPoint model paper. IT includes 10 new questions and one with reconstructed options. Find 10 extra English and computer questions in My papers."));
  }
  showDialog("Paper pattern", rows);
};

function questionCount(item) {
  return item.sections.reduce((total, section) => total + section.questions.length, 0);
}

function paperName(item) {
  return item.isMock || item.id === "psca-extra" || item.id.startsWith("local-") ? item.title : item.subtitle;
}

// A combination only stores paper IDs. Each set has its own answers and score.
function combinePapers(items) {
  const members = items.map(item => item.id);
  return {
    id: "combined:" + members.join("+"),
    members,
    title: "Combined practice",
    subtitle: items.map(paperName).join(" + "),
    minutes: 0,
    sections: items.flatMap(item => item.sections.map(section => ({
      ...section,
      name: paperName(item) + " / " + section.name,
    }))),
  };
}

function icon(name) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  const use = document.createElementNS(ns, "use");
  use.setAttribute("href", "#" + name);
  svg.setAttribute("aria-hidden", "true");
  svg.append(use);
  return svg;
}

function paperEntry(item) {
  const count = questionCount(item);
  const saved = savedAttempt(item);
  const hasAttempt = saved?.answers?.length === count;
  const finished = hasAttempt && (saved.submitted || (saved.deadline && saved.deadline <= Date.now()));
  const time = item.minutes ? item.minutes + " minutes" : "Untimed";
  const entry = button(null, "card paper-item", () => openPaper(item));
  const symbol = element("span", null, "paper-icon");
  symbol.append(icon(item.members ? "papers" : item.minutes ? "watch" : item.id === "psca-extra" ? "list" : "doc"));
  const details = element("span", null, "paper-details");
  const name = paperName(item);
  details.append(element("strong", name), element("span", name === item.title ? item.subtitle : item.title));
  const meta = element("small", count + (count === 1 ? " MCQ" : " MCQs") + "  ·  " + time);
  if (hasAttempt) {
    const answered = saved.answers.filter(Boolean).length;
    meta.append(element("b", finished ? "Completed" : answered + " answered"));
  }
  details.append(meta);
  const action = element("span", finished ? "View result" : hasAttempt ? "Resume" : "Start paper", "paper-action");
  action.append(icon("arrow"));
  entry.append(symbol, details, action);
  return entry;
}

function showLibrary() {
  pauseCurrentPaper();
  paper = attempt = null;
  $("intro").hidden = $("exam").hidden = $("results").hidden = $("library").hidden = true;
  $("picker").hidden = false;
  document.title = "Choose a paper · PaperPrep";
  $("paperList").replaceChildren(...papers.map(paperEntry));
  for (const ids of combinations) {
    const items = ids.map(id => papers.find(item => item.id === id));
    if (items.every(Boolean)) $("paperList").append(paperEntry(combinePapers(items)));
  }
  window.scrollTo(0, 0);
}

$("library").onclick = showLibrary;
$("combine").onclick = () => {
  const selected = new Set();
  const start = button("Select at least two", "primary", () => {
    const set = combinePapers(papers.filter(item => selected.has(item)));
    if (!combinations.some(ids => ids.join("+") === set.members.join("+"))) {
      combinations.push(set.members);
      write("combinations", combinations);
    }
    openPaper(set);
  });
  start.disabled = true;
  const choices = papers.map(item => {
    const label = element("label", null, "combine-choice");
    const box = element("input");
    box.type = "checkbox";
    box.onchange = () => {
      if (box.checked) selected.add(item);
      else selected.delete(item);
      start.disabled = selected.size < 2;
      const count = Array.from(selected).reduce((n, p) => n + questionCount(p), 0);
      start.textContent = start.disabled ? "Select at least two" : "Open " + count + " MCQs";
    };
    label.append(box, element("span", paperName(item)), element("small", questionCount(item) + " MCQs"));
    return label;
  });
  showDialog("Combine papers", [
    element("p", "Choose two or more papers for one untimed test. Your individual attempts stay separate."),
    ...choices,
  ], [button("Cancel", "outline", closeDialog), start]);
};

// Plain text imports are local and untimed. Each block has four options and a key.
// Also accept the Question No. / Question / Answer layout in the supplied text.
const example = `Which planet is known as the Red Planet?
A: Venus
B: Mars
C: Jupiter
D: Saturn
Answer: B
Explanation: Iron oxides give the planet its reddish colour.`;

function parsePaper(text) {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const header = /^Question No\.?\s*:/i;
  const hasNumbers = lines.some(line => header.test(line));
  const blocks = [];
  let block = [];
  let hasAnswer = false;
  for (const line of lines) {
    if (header.test(line)) {
      if (block.some(item => /^Question:/i.test(item))) blocks.push(block);
      block = [];
      continue;
    }
    if (!hasNumbers && hasAnswer && !/^Explanation:/i.test(line)) {
      blocks.push(block);
      block = [];
      hasAnswer = false;
    }
    block.push(line);
    if (/^Answer\s*:/i.test(line)) hasAnswer = true;
  }
  if (block.length) blocks.push(block);
  if (!blocks.length) throw new Error("Add at least one question and an Answer line.");
  return blocks.map((lines, index) => {
    const prompt = hasNumbers ? lines.find(line => /^Question:/i.test(line)) : lines[0];
    const text = prompt?.replace(/^(?:Question:|\d+[.)])\s*/i, "");
    const choices = lines.slice(lines.indexOf(prompt) + 1);
    const options = Array.from(letters, letter => {
      const prefix = new RegExp("^" + letter + "[.):]\\s*", "i");
      const matches = choices.filter(line => prefix.test(line));
      if (matches.length === 1) return matches[0].replace(prefix, "");
    });
    const answer = lines.find(line => /^Answer\s*:/i.test(line))?.split(":")[1].trim().toUpperCase();
    if (!text || !options.every(Boolean) || !/^[A-D]$/.test(answer)) {
      throw new Error("Check question " + (index + 1) + ". Include A–D and an Answer letter.");
    }
    const urdu = hasNumbers && choices.find(line => /^[\u0600-\u06ff]/.test(line) && !line.startsWith("اردو کثیر"));
    const explanation = lines.find(line => /^Explanation:/i.test(line))?.replace(/^Explanation:\s*/i, "");
    return { text, urdu, options, answer, explanation };
  });
}

function showUpload() {
  const template = element("a", "Download .txt template", "link");
  template.download = "practice-paper.txt";
  template.href = "data:text/plain;charset=utf-8," + encodeURIComponent(example + "\n");
  const title = element("input");
  title.placeholder = "Paper title";
  title.setAttribute("aria-label", "Paper title");
  const file = element("input");
  file.type = "file";
  file.accept = ".txt,text/plain";
  file.setAttribute("aria-label", "Choose a text file");
  const area = element("textarea");
  area.placeholder = example;
  area.setAttribute("aria-label", "Paste questions");
  area.rows = 8;
  const error = element("p", "", "wrong");
  error.setAttribute("role", "alert");
  file.onchange = async () => {
    const chosen = file.files[0];
    if (!chosen) return;
    try {
      if (!chosen.name.toLowerCase().endsWith(".txt")) throw new Error("Choose a .txt file.");
      area.value = await chosen.text();
      title.value = chosen.name.replace(/\.txt$/i, "");
      error.textContent = "";
    } catch (e) {
      error.textContent = e.message;
    }
  };
  const add = button("Start practice", "primary", () => {
    try {
      const questions = parsePaper(area.value);
      const upload = {
        id: "local-" + Date.now(), title: title.value.trim() || "My practice paper",
        subtitle: "Uploaded paper", minutes: 0, sections: [{ name: "Practice", questions }],
      };
      papers.push(upload);
      write("uploads", papers.slice(builtInPapers.length));
      openPaper(upload);
    } catch (e) {
      error.textContent = e.message;
    }
  });
  showDialog("Upload paper", [
    element("p", "Choose a .txt file or paste questions below. Repeat the example for each MCQ. Explanations are optional."),
    template, title, file, area, error, element("small", "Papers and results stay in this browser."),
  ], [button("Cancel", "outline", closeDialog), add]);
}

$("import").onclick = showUpload;

// Typing is separate from the 100 MCQs. These are practice measurements only.
const typingSamples = [
  "The morning shift began with a check of the call log. Each operator compared the street name with the map and entered the time of the report. A caller described a white van near the main gate of the park. The operator read back the location and asked the caller to confirm the details.",
  "A clear report helps the next team understand what happened. Use short sentences and record only the facts that can be confirmed. When two calls refer to the same incident, keep both reference numbers and explain how they are related. Review the names and times before saving the final note.",
  "At the end of the shift the supervisor reviewed a list of open cases. One entry had a missing street number, so the team checked the earlier notes. Another entry described a traffic delay near the railway station. The update included the direction of travel and the nearest crossing.",
];
let sampleIndex = 0;
let typingInterval;

function typingPractice() {
  clearInterval(typingInterval);
  const text = typingSamples.slice(sampleIndex).concat(typingSamples.slice(0, sampleIndex)).join(" ");
  sampleIndex = (sampleIndex + 1) % typingSamples.length;
  const copy = element("div", null, "typing-copy");
  const characters = Array.from(text, char => element("span", char));
  copy.append(...characters);
  const input = element("textarea");
  input.rows = 3;
  input.maxLength = text.length;
  input.spellcheck = false;
  input.autocomplete = "off";
  input.placeholder = "Start typing here…";
  input.setAttribute("aria-label", "Type the passage");
  input.onpaste = input.ondrop = event => event.preventDefault();
  const stats = element("strong", "60 seconds · Target 30 WPM");
  const note = element("p", "The minute starts with your first keystroke. Five typed characters count as one word. Accuracy compares characters by position.");
  let started;
  let matches = 0;
  function update() {
    const elapsed = Math.min(60000, performance.now() - started);
    const length = input.value.length;
    const accuracy = length ? Math.round(100 * matches / length) : 0;
    const done = elapsed >= 60000 || length === text.length;
    const wpm = Math.round(length * 12000 / Math.max(1000, elapsed));
    stats.textContent = (done ? "Finished" : Math.ceil(60 - elapsed / 1000) + " seconds left")
      + " · " + wpm + " WPM · " + accuracy + "% accuracy";
    if (done) {
      input.readOnly = true;
      clearInterval(typingInterval);
      note.textContent = "Practice result only. The official typing test is scored separately out of 30.";
    }
  }
  input.oninput = () => {
    if (started === undefined) {
      started = performance.now();
      typingInterval = setInterval(update, 200);
    }
    const value = input.value;
    matches = 0;
    characters.forEach((span, i) => {
      const correct = value[i] === text[i];
      if (correct) matches++;
      span.className = i >= value.length ? "" : correct ? "typed" : "mistyped";
    });
    const next = characters[value.length];
    if (next) {
      next.className = "cursor";
      copy.scrollTop = next.offsetTop - copy.clientHeight / 3;
    }
    update();
  };
  showDialog("Typing practice", [stats, copy, input, note], [
    button("Close", "outline", closeDialog), button("New passage", "primary", typingPractice),
  ]);
  input.focus();
}

$("popup").addEventListener("close", () => clearInterval(typingInterval));
$("typing").onclick = $("typeAfter").onclick = typingPractice;
showLibrary();
window.addEventListener("pagehide", pauseCurrentPaper);
window.addEventListener("pageshow", event => {
  if (event.persisted) showLibrary();
});
setInterval(tick, 1000);
document.addEventListener("visibilitychange", tick);
