# Triết học Mác – Lênin exam practice

A static site for practising the multiple-choice final exam: timed mock exams, practice by topic, a list of past mistakes, and a searchable question list.

- `questions.js` holds the chapters, topics and questions (`a` is the index of the right option, `e` an explanation with the textbook page, `f` marks options that must keep their order, such as "Cả a, b và c").
- `app.js` and `style.css` are the whole app. No build step: open `index.html` or serve the folder.
- Spaced repetition: every answer schedules the question again after 1, 3, 7, 16, 35, then 70 days. A miss brings it back the same day, a guess the next day. With an exam date set, reviews that would fall after the exam move into the week before it. The scheduler sits between `srs:start` and `srs:end` in `app.js`.
- The Today page sets the daily order: due reviews, a pretest for a new topic, new questions, and a weekly mock exam. Practice hides the options until you try to recall the answer (can be turned off).
- The Progress page reports recall after a week or more, mastery, confident errors and mock scores, and saves or loads a backup file.
- When you change a file, raise `?v=` in `index.html` so browsers fetch it again.
- Progress is stored in the browser's localStorage only.

Page numbers refer to *Giáo trình Triết học Mác – Lênin (dành cho bậc đại học hệ không chuyên lý luận chính trị)*, 2021. Unofficial study aid.
