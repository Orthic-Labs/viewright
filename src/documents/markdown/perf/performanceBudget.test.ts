import { describe, expect, it } from "vitest";
import {
  PerformanceBudgetTracker,
  measurePerformance,
  DEFAULT_PERFORMANCE_BUDGETS,
} from "./performanceBudget";

describe("PerformanceBudgetTracker", () => {
  it("records samples and reports violations", () => {
    const t = new PerformanceBudgetTracker();
    t.record("analyzeMarkdown", 10);
    t.record("analyzeMarkdown", 200);
    expect(t.violations()).toHaveLength(1);
  });

  it("average computes the mean across the last N samples", () => {
    const t = new PerformanceBudgetTracker();
    for (let i = 0; i < 5; i++) t.record("projectToPm", i * 10);
    expect(t.average("projectToPm", 5)).toBe(20);
  });

  it("clear drops every sample", () => {
    const t = new PerformanceBudgetTracker();
    t.record("analyzeMarkdown", 100);
    t.clear();
    expect(t.violations()).toHaveLength(0);
  });

  it("respects default budgets", () => {
    expect(DEFAULT_PERFORMANCE_BUDGETS.analyzeMarkdown).toBe(50);
    expect(DEFAULT_PERFORMANCE_BUDGETS.projectToPm).toBe(100);
    expect(DEFAULT_PERFORMANCE_BUDGETS.applyCommand).toBe(80);
  });
});

describe("measurePerformance", () => {
  it("times the supplied function", () => {
    const t = new PerformanceBudgetTracker();
    const result = measurePerformance(t, "analyzeMarkdown", () => {
      let acc = 0;
      for (let i = 0; i < 1000; i++) acc += i;
      return acc;
    });
    expect(typeof result).toBe("number");
    expect(t.average("analyzeMarkdown")).toBeGreaterThan(0);
  });
});
