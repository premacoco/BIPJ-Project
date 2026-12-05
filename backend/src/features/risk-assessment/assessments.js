const answerOptions = new Set(['Yes', 'Partly', 'No', 'Unsure']);
const revenueOptions = new Set(['', 'Under S$500k', 'S$500k–S$1m', 'S$1m–S$5m', 'Over S$5m', 'Prefer not to say']);

function anniversary(date) {
  const [year, month, day] = date.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year + 1, month, 0)).getUTCDate();
  return new Date(Date.UTC(year + 1, month - 1, Math.min(day, lastDay))).toISOString().slice(0, 10);
}

export function createAssessments(today = () => new Date().toISOString().slice(0, 10)) {
  const histories = new Map();

  function summaryFor(latest, industry, date) {
    if (!latest) return null;
    const industryChanged = latest.industry !== industry;
    const reviewDate = industryChanged ? date : anniversary(latest.date);
    return { completedOn: latest.date, reviewDate, isDue: date >= reviewDate, industryChanged };
  }

  function summary(id, industry) {
    return summaryFor(histories.get(id)?.[0], industry, today());
  }

  function forOrganisation(id, industry) {
    return { summary: summary(id, industry), records: histories.get(id) ?? [] };
  }

  function save(id, industry, body) {
    const { answers, revenueRange } = body ?? {};
    if (!Array.isArray(answers) || answers.length !== 4 || answers.some(answer => !answerOptions.has(answer)) ||
        !revenueOptions.has(revenueRange)) {
      return { status: 400, error: 'Answer all four questions and check the optional revenue range.' };
    }
    if (body.industry !== industry) {
      return { status: 409, error: 'The SME industry changed. Refresh this page and review the new questions.' };
    }
    const records = histories.get(id) ?? [];
    const date = today();
    const previous = summaryFor(records[0], industry, date);
    if (previous && !previous.isDue) {
      return { status: 409, error: 'Your SME has already completed this assessment. Refresh to see the saved results.' };
    }
    histories.set(id, [{ industry, answers, revenueRange, date }, ...records]);
    return { status: 201, ...forOrganisation(id, industry) };
  }

  return { summary, forOrganisation, save };
}
