import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  AIProjectPlan,
  AITaskBreakdown,
  DashboardSummary,
  ExecutiveBrief,
  MyFocusPlan,
  Profile,
  Project,
  Subtask,
  TaskItem,
} from '../types/domain.ts';

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to enable SM3 Intelligence.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatAiError(error: unknown): Error {
  const msg = error instanceof Error ? error.message : 'AI request failed';
  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED')) {
    return new Error('Gemini API key is invalid or unauthorized. Please check Settings > Secrets.');
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return new Error('AI rate limit reached. Please try again in a few moments.');
  }
  return new Error(msg);
}

export async function generateExecutiveBrief(
  summary: DashboardSummary,
  user: Profile,
): Promise<ExecutiveBrief> {
  const ai = getClient();
  const today = new Date().toISOString().slice(0, 10);

  const contextPayload = {
    today,
    viewer: { name: user.fullName, role: user.role, department: user.department },
    metrics: summary.metrics,
    pipelineCounts: summary.pipelineCounts,
    projectHealth: summary.projectHealth.slice(0, 12),
    workload: summary.workload.slice(0, 15).map((w) => ({
      name: w.fullName,
      department: w.department,
      openTasks: w.openTasks,
      urgentOrHigh: w.urgentOrHigh,
      overdueTasks: w.overdueTasks,
      doneTasks: w.doneTasks,
    })),
    upcomingMilestones: summary.upcomingMilestones.slice(0, 8).map((m) => ({
      title: m.title,
      project: m.projectTitle,
      dueDate: m.dueDate,
      priority: m.priority,
      status: m.status,
      isMilestone: m.isMilestone,
      assignee: m.assignee?.fullName ?? 'Unassigned',
    })),
  };

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Analyze this live SM3 Flow company project workspace snapshot and generate a sharp, actionable executive brief:\n${JSON.stringify(contextPayload)}`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          'You are an executive operations advisor for SM3 Flow. Ground every insight strictly in the provided JSON numbers, projects, tasks, and team members. Never invent fake projects or people. Keep headline under 18 words, priorities to 3 concise bullets, risks to 2-3 concise bullets, and workloadRecommendation to 1-2 crisp sentences.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            headline: { type: Type.STRING },
            priorities: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            risks: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            workloadRecommendation: { type: Type.STRING },
          },
          required: ['headline', 'priorities', 'risks', 'workloadRecommendation'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as Omit<ExecutiveBrief, 'generatedAt'>;
    return {
      headline: parsed.headline || 'Workspace status synchronized.',
      priorities: Array.isArray(parsed.priorities) ? parsed.priorities.slice(0, 4) : [],
      risks: Array.isArray(parsed.risks) ? parsed.risks.slice(0, 4) : [],
      workloadRecommendation:
        parsed.workloadRecommendation || 'Continue monitoring task distribution across active projects.',
      generatedAt: new Date().toISOString(),
    };
  } catch (error) {
    throw formatAiError(error);
  }
}

export async function generateProjectTaskPlan(
  project: Project,
  existingTasks: TaskItem[],
  goal?: string,
): Promise<AIProjectPlan> {
  const ai = getClient();

  const contextPayload = {
    project: {
      title: project.title,
      department: project.department,
      status: project.status,
      description: project.description,
      startDate: project.startDate,
      endDate: project.endDate,
    },
    existingTaskTitles: existingTasks.slice(0, 30).map((t) => ({
      title: t.title,
      status: t.status,
      priority: t.priority,
    })),
    requestedGoal: goal?.trim() || 'Build a balanced, actionable delivery plan with clear milestones.',
  };

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Generate 5 to 7 non-duplicate tasks (including 1-2 key milestones) for this project:\n${JSON.stringify(contextPayload)}`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          'You are a senior technical project planner. Produce realistic, concrete tasks tailored to the project department, dates, and existing tasks without duplicating existingTaskTitles. Keep descriptions crisp markdown with bullet acceptance criteria, tags lowercase (1-3 per task), dueOffsetDays between 1 and 45 days from today, status one of backlog/todo/in_progress, and 2-4 concise subtasks per task.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            rationale: { type: Type.STRING },
            suggestedTasks: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  description: { type: Type.STRING },
                  priority: { type: Type.STRING, enum: ['low', 'medium', 'high', 'urgent'] },
                  status: { type: Type.STRING, enum: ['backlog', 'todo', 'in_progress'] },
                  dueOffsetDays: { type: Type.INTEGER },
                  isMilestone: { type: Type.BOOLEAN },
                  tags: { type: Type.ARRAY, items: { type: Type.STRING } },
                  subtasks: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: [
                  'title',
                  'description',
                  'priority',
                  'status',
                  'dueOffsetDays',
                  'isMilestone',
                  'tags',
                  'subtasks',
                ],
              },
            },
          },
          required: ['rationale', 'suggestedTasks'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as AIProjectPlan;
    return {
      rationale: parsed.rationale || 'Structured delivery plan based on your project scope.',
      suggestedTasks: Array.isArray(parsed.suggestedTasks)
        ? parsed.suggestedTasks.slice(0, 10)
        : [],
    };
  } catch (error) {
    throw formatAiError(error);
  }
}

export async function generateTaskBreakdown(
  task: TaskItem,
  existingSubtasks: Subtask[],
): Promise<AITaskBreakdown> {
  const ai = getClient();

  const contextPayload = {
    title: task.title,
    project: task.projectTitle ?? '',
    currentDescription: task.description ?? '',
    priority: task.priority,
    status: task.status,
    dueDate: task.dueDate,
    existingSubtasks: existingSubtasks.map((s) => s.title),
  };

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Refine this task into clear markdown acceptance criteria and propose 3 to 5 missing actionable subtasks:\n${JSON.stringify(contextPayload)}`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          'You are an engineering and creative operations lead. Write concise, practical acceptance criteria using ## Overview and - bullet points in improvedDescription. Propose 3-5 non-duplicate concrete subtasks. Keep priorityAdvice to 1 crisp sentence.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            improvedDescription: { type: Type.STRING },
            subtasks: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            priorityAdvice: { type: Type.STRING },
          },
          required: ['improvedDescription', 'subtasks', 'priorityAdvice'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as AITaskBreakdown;
    return {
      improvedDescription: parsed.improvedDescription || task.description || '',
      subtasks: Array.isArray(parsed.subtasks) ? parsed.subtasks.slice(0, 6) : [],
      priorityAdvice: parsed.priorityAdvice || '',
    };
  } catch (error) {
    throw formatAiError(error);
  }
}

export async function generateMyFocusPlan(
  tasks: TaskItem[],
  user: Profile,
): Promise<MyFocusPlan> {
  const openTasks = tasks.filter((t) => t.status !== 'done');
  if (openTasks.length === 0) {
    return {
      summary: 'Your queue is completely clear — no open tasks currently assigned.',
      focusSequence: [],
      watchout: 'Review project boards to pick up upcoming deliverables.',
    };
  }

  const ai = getClient();
  const today = new Date().toISOString().slice(0, 10);

  const contextPayload = {
    today,
    assignee: { name: user.fullName, department: user.department, role: user.role },
    openTasks: openTasks.slice(0, 25).map((t) => ({
      taskId: t.id,
      title: t.title,
      project: t.projectTitle ?? '',
      priority: t.priority,
      status: t.status,
      dueDate: t.dueDate,
      isMilestone: t.isMilestone,
      subtasksRemaining: (t.subtaskCount ?? 0) - (t.completedSubtaskCount ?? 0),
    })),
  };

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Prioritize the top 3-4 tasks this teammate should tackle today based strictly on urgency, overdue dates, milestones, and current status:\n${JSON.stringify(contextPayload)}`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          'You are a thoughtful productivity coach for SM3 Flow. Only reference taskId and title values that exist in openTasks. Keep summary under 22 words, focusSequence to 3-4 ordered items with concise reasons, and watchout to 1 short sentence.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING },
            focusSequence: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  taskId: { type: Type.INTEGER },
                  title: { type: Type.STRING },
                  reason: { type: Type.STRING },
                },
                required: ['taskId', 'title', 'reason'],
              },
            },
            watchout: { type: Type.STRING },
          },
          required: ['summary', 'focusSequence', 'watchout'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as MyFocusPlan;
    const validIds = new Set(openTasks.map((t) => t.id));
    return {
      summary: parsed.summary || 'Prioritized sequence for your active workload.',
      focusSequence: Array.isArray(parsed.focusSequence)
        ? parsed.focusSequence.filter((item) => validIds.has(item.taskId)).slice(0, 4)
        : [],
      watchout: parsed.watchout || '',
    };
  } catch (error) {
    throw formatAiError(error);
  }
}
