const { calculateFollowUpPriority, getPriorityLabel } = require('../services/followUpPriority');

describe('FollowUp Priority Scoring Service', () => {
  const refDate = new Date('2026-12-02T14:00:00.000Z');

  test('maps score thresholds to critical, high, medium, and low labels', () => {
    expect(getPriorityLabel(70)).toBe('critical');
    expect(getPriorityLabel(95)).toBe('critical');
    expect(getPriorityLabel(69)).toBe('high');
    expect(getPriorityLabel(40)).toBe('high');
    expect(getPriorityLabel(39)).toBe('medium');
    expect(getPriorityLabel(20)).toBe('medium');
    expect(getPriorityLabel(19)).toBe('low');
    expect(getPriorityLabel(0)).toBe('low');
  });

  test('scores overdue follow-up (+50 plus +2 per day overdue, capped at +20)', () => {
    const threeDaysOverdue = calculateFollowUpPriority(
      {
        dueDate: new Date('2026-11-29T10:00:00.000Z'),
        isHighRisk: false,
        attempts: [],
        status: 'pending',
      },
      refDate
    );
    expect(threeDaysOverdue).toEqual({
      score: 56,
      label: 'high',
      daysOverdue: 3,
      attemptCount: 0,
    });

    const fifteenDaysOverdue = calculateFollowUpPriority(
      {
        dueDate: new Date('2026-11-17T10:00:00.000Z'),
        isHighRisk: false,
        attempts: [],
        status: 'pending',
      },
      refDate
    );
    expect(fifteenDaysOverdue).toEqual({
      score: 70,
      label: 'critical',
      daysOverdue: 15,
      attemptCount: 0,
    });
  });

  test('scores due-today follow-up (+30) and stacks with high-risk (+25)', () => {
    const dueTodayNormal = calculateFollowUpPriority(
      {
        dueDate: new Date('2026-12-02T08:00:00.000Z'),
        isHighRisk: false,
        attempts: [],
        status: 'pending',
      },
      refDate
    );
    expect(dueTodayNormal).toEqual({
      score: 30,
      label: 'medium',
      daysOverdue: 0,
      attemptCount: 0,
    });

    const dueTodayHighRisk = calculateFollowUpPriority(
      {
        dueDate: new Date('2026-12-02T20:00:00.000Z'),
        isHighRisk: true,
        attempts: [],
        status: 'pending',
      },
      refDate
    );
    expect(dueTodayHighRisk).toEqual({
      score: 55,
      label: 'high',
      daysOverdue: 0,
      attemptCount: 0,
    });
  });

  test('scores high-risk overdue follow-up with 2+ failed attempts as critical', () => {
    const criticalCase = calculateFollowUpPriority(
      {
        dueDate: new Date('2026-12-01T10:00:00.000Z'),
        isHighRisk: true,
        status: 'called',
        attempts: [
          { outcome: 'no_answer' },
          { outcome: 'wrong_number' },
        ],
      },
      refDate
    );

    // 1 day overdue (50 + 2) + high risk (25) + 2 failed attempts (10) = 87
    expect(criticalCase).toEqual({
      score: 87,
      label: 'critical',
      daysOverdue: 1,
      attemptCount: 2,
    });
  });

  test('scores due within 3 days (+10) and >3 days (0), and ignores failed-attempt bonus once reached', () => {
    const dueInTwoDays = calculateFollowUpPriority(
      {
        dueDate: new Date('2026-12-04T09:00:00.000Z'),
        isHighRisk: false,
        attempts: [],
        status: 'pending',
      },
      refDate
    );
    expect(dueInTwoDays).toEqual({
      score: 10,
      label: 'low',
      daysOverdue: 0,
      attemptCount: 0,
    });

    const dueInFiveDays = calculateFollowUpPriority(
      {
        dueDate: new Date('2026-12-07T09:00:00.000Z'),
        isHighRisk: false,
        attempts: [],
        status: 'pending',
      },
      refDate
    );
    expect(dueInFiveDays).toEqual({
      score: 0,
      label: 'low',
      daysOverdue: 0,
      attemptCount: 0,
    });

    const reachedAfterTwoFails = calculateFollowUpPriority(
      {
        dueDate: new Date('2026-12-02T09:00:00.000Z'),
        isHighRisk: false,
        status: 'reached',
        attempts: [
          { outcome: 'no_answer' },
          { outcome: 'no_answer' },
          { outcome: 'reached' },
        ],
      },
      refDate
    );
    // Due today (+30) only; no +10 since patient was reached
    expect(reachedAfterTwoFails).toEqual({
      score: 30,
      label: 'medium',
      daysOverdue: 0,
      attemptCount: 3,
    });
  });
});
