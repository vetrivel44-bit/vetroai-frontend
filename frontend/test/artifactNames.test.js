import test from "node:test";
import assert from "node:assert/strict";
import { artifactDate, artifactLanguage, artifactNames, nameFromCode, newArtifactTitle } from "../src/lib/artifactNames.js";

test("an artifact is named after what's inside it", () => {
  assert.equal(nameFromCode("function deepClone(obj) {\n  return obj;\n}", "javascript"), "Deep clone function");
  assert.equal(nameFromCode("#!/usr/bin/env python3\n# -*- coding: utf-8 -*-\nimport sys\n\ndef fibonacci(n):\n    return n", "python"), "Fibonacci function");
  assert.equal(nameFromCode("import math\n\nclass LinkedList:\n    def __init__(self):\n        pass", "python"), "Linked list class");
  assert.equal(nameFromCode("// Snake game in canvas\nlet a = 1;", "js"), "Snake game in canvas");
  assert.equal(nameFromCode("<html><head><title>Pomodoro Timer</title></head></html>", "html"), "Pomodoro Timer");
  assert.equal(nameFromCode("<html><body><h1>Weather <b>Dashboard</b></h1></body></html>", "html"), "Weather Dashboard");
  assert.equal(nameFromCode("public class Main {\n  public static int binarySearch(int[] a, int k) {\n  }\n}", "java"), "Binary search function");
  assert.equal(nameFromCode("#include <iostream>\nint factorial(int n) {\n  return n;\n}\nint main() {\n}", "cpp"), "Factorial function");
  assert.equal(nameFromCode("The quick brown fox\nsecond line", "text"), "The quick brown fox");
  // Nothing to go on: a plain name, never "Run_code code".
  assert.equal(nameFromCode("<div>hi</div>", "html"), "Web page");
  assert.equal(nameFromCode("print(sum(range(10)))", "run_code"), "Python code");
  assert.equal(artifactLanguage("run_code(python)"), "python");
});

test("no two artifacts share a name, and old names are shown the new way", () => {
  const arts = [
    { id: "a", title: "Python code", code: "print(1)", language: "python", createdAt: 1 },
    { id: "b", title: "python snippet", code: "print(2)", language: "python", createdAt: 2 },
    { id: "c", title: "Run_code code", code: "print(3)", language: "run_code", createdAt: 3 },
    { id: "d", title: "HTML snippet", code: "<title>Quiz app</title>", language: "html", createdAt: 4 },
    { id: "e", title: "My page", code: "<p>", language: "html", createdAt: 5 },
  ];
  assert.deepEqual([...artifactNames(arts).values()], ["Python code", "Python code 2", "Python code 3", "Quiz app", "My page"]);
  assert.equal(newArtifactTitle("print(4)", "python", undefined, arts), "Python code 4");
  assert.equal(newArtifactTitle("<title>Quiz app</title><p>2", "html", "Web page", arts), "Quiz app 2");
});

test("dates read day, month in words, year", () => {
  assert.equal(artifactDate(Date.UTC(2026, 11, 16, 12)), "16 Dec 2026");
  assert.equal(artifactDate("nope"), "");
});
