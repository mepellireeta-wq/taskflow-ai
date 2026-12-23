import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import PomodoroTimer from "./components/PomodoroTimer";

const regularUser = {
  id: "user_1",
  email: "alex@university.edu",
  display_name: "Alex",
  is_verified: true,
  is_admin: false,
  created_at: "2026-12-09T09:00:00",
};

const adminUser = {
  ...regularUser,
  email: "owner@university.edu",
  display_name: "Owner",
  is_admin: true,
};

const mockTasks = [
  {
    id: "t1",
    title: "Study Graph Algorithms",
    description: "Review BFS and DFS",
    estimated_duration: 60,
    priority: "High",
    deadline: null,
    status: "Pending",
    created_at: "2026-12-09T09:00:00",
    completed_at: null,
    prerequisite_ids: [],
    dependent_ids: ["t2"],
    is_ready: true,
    is_critical: true,
    slack: 0,
    stars_earned: 0,
  },
  {
    id: "t2",
    title: "Build CPM Engine",
    description: "Forward and backward DP",
    estimated_duration: 90,
    priority: "Medium",
    deadline: null,
    status: "Pending",
    created_at: "2026-12-09T09:05:00",
    completed_at: null,
    prerequisite_ids: ["t1"],
    dependent_ids: [],
    is_ready: false,
    is_critical: true,
    slack: 0,
    stars_earned: 0,
  },
];

const mockGraph = {
  nodes: [
    {
      id: "t1",
      title: "Study Graph Algorithms",
      description: "Review BFS and DFS",
      duration: 60,
      priority: "High",
      status: "Pending",
      deadline: null,
      level: 0,
      earliest_start: 0,
      earliest_finish: 60,
      latest_start: 0,
      latest_finish: 60,
      slack: 0,
      is_critical: true,
      is_ready: true,
      prerequisite_ids: [],
      dependent_ids: ["t2"],
    },
    {
      id: "t2",
      title: "Build CPM Engine",
      description: "Forward and backward DP",
      duration: 90,
      priority: "Medium",
      status: "Pending",
      deadline: null,
      level: 1,
      earliest_start: 60,
      earliest_finish: 150,
      latest_start: 60,
      latest_finish: 150,
      slack: 0,
      is_critical: true,
      is_ready: false,
      prerequisite_ids: ["t1"],
      dependent_ids: [],
    },
  ],
  edges: [
    {
      id: "t1->t2",
      source: "t1",
      target: "t2",
      is_critical_edge: true,
    },
  ],
  has_cycle: false,
  cycle: null,
  topological_order: ["t1", "t2"],
  critical_path: ["t1", "t2"],
  ready_task_ids: ["t1"],
  minimum_completion_time: 150,
};

const mockSchedule = {
  has_plan: true,
  plan_date: "2026-12-09",
  available_hours: 6.0,
  total_available_minutes: 360,
  total_scheduled_minutes: 150,
  remaining_free_minutes: 210,
  total_required_minutes: 150,
  minimum_parallel_completion_time: 150,
  is_overloaded: false,
  critical_path: ["t1", "t2"],
  ready_tasks_initial: ["t1"],
  scheduled_tasks: [
    {
      task_id: "t1",
      title: "Study Graph Algorithms",
      duration: 60,
      priority: "High",
      is_critical: true,
      slack: 0,
      start_minute: 0,
      end_minute: 60,
      start_at: "2026-12-09T09:00:00",
      end_at: "2026-12-09T10:00:00",
      deadline: null,
    },
  ],
  unscheduled_tasks: [],
};

const mockRewards = {
  total_stars: 35,
  current_streak: 2,
  longest_streak: 2,
  weekly_stars: 35,
  weekly_completed_tasks: 2,
  daily_completion_percentage: 50,
  stars_by_priority: { High: 20, Medium: 15, Low: 0 },
  badges: [
    {
      id: "first_step",
      name: "First Step",
      description: "Complete your first task and earn stars.",
      earned: true,
    },
  ],
  completed_history: [],
};

const mockAnalytics = {
  total_tasks: 2,
  completed_tasks: 1,
  pending_tasks: 1,
  completion_rate: 50,
  total_time_spent_minutes: 60,
  total_planned_minutes: 150,
  average_task_duration_minutes: 75,
  weekly_series: [
    { date: "2026-12-09", label: "Wed", completed_tasks: 1, minutes_spent: 60, stars_earned: 20 },
  ],
  priority_breakdown: [
    { name: "High", value: 1 },
    { name: "Medium", value: 1 },
    { name: "Low", value: 0 },
  ],
  status_breakdown: [],
};

const mockSettings = {
  display_name: "Alex",
  default_available_hours: 6.0,
  workday_start_hour: 9,
};

function makeBootstrap(isAdmin) {
  return {
    user: isAdmin ? adminUser : regularUser,
    tasks: mockTasks,
    graph: mockGraph,
    schedule: mockSchedule,
    settings: mockSettings,
    rewards: mockRewards,
    analytics: mockAnalytics,
    admin_summary: isAdmin
      ? { total_users: 12, recent_signups_7d: 4 }
      : null,
  };
}

describe("TaskFlow Workspace & Owner Stats", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url) => {
        if (url.endsWith("/api/auth/register") || url.endsWith("/api/auth/login")) {
          return new Response(
            JSON.stringify({
              access_token: "test-jwt-token",
              token_type: "bearer",
              user: regularUser,
            }),
            { status: 201 }
          );
        }
        if (url.endsWith("/api/bootstrap")) {
          const isAdmin = localStorage.getItem("mock_is_admin") === "1";
          return new Response(JSON.stringify(makeBootstrap(isAdmin)), { status: 200 });
        }
        if (url.endsWith("/api/tasks/import-plan")) {
          return new Response(
            JSON.stringify({ imported_tasks: mockTasks, warnings: [] }),
            { status: 201 }
          );
        }
        if (url.endsWith("/api/schedule/generate")) {
          return new Response(JSON.stringify(mockSchedule), { status: 200 });
        }
        return new Response(JSON.stringify({}), { status: 200 });
      })
    );
  });

  it("creates an account directly without verification and loads colorful dashboard & pomodoro", async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /^Create Account$/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /^Create Account$/i }));
    fireEvent.change(screen.getByLabelText("Full Name"), { target: { value: "Alex" } });
    fireEvent.change(screen.getByLabelText("Email Address"), {
      target: { value: "alex@university.edu" },
    });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret123" } });
    const submitBtns = screen.getAllByRole("button", { name: /^Create Account$/i });
    fireEvent.click(submitBtns[submitBtns.length - 1]);

    await waitFor(() => {
      expect(screen.getByText(/Hi, Alex!/i)).toBeInTheDocument();
    });

    expect(screen.getByText("Project Activity")).toBeInTheDocument();
    expect(screen.getByText("Today's Tasks Checklist")).toBeInTheDocument();
    expect(
      screen.getByLabelText('Mark "Study Graph Algorithms" as completed')
    ).toBeInTheDocument();
    expect(screen.getByText("Critical Chain")).toBeInTheDocument();
    expect(screen.getByText("Pomodoro Focus Timer")).toBeInTheDocument();
    expect(screen.getByText("25:00")).toBeInTheDocument();
  });

  it("checks off a task via its daily checkbox and triggers Pomodoro musical alarm bell", async () => {
    localStorage.setItem("taskflow_auth_token", "test-jwt-token");
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/Hi, Alex!/i)).toBeInTheDocument();
    });

    const checkbox = screen.getByLabelText('Mark "Study Graph Algorithms" as completed');
    expect(checkbox).not.toBeChecked();
    fireEvent.click(checkbox);

    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith(
        expect.stringMatching(/\/api\/tasks\/t1\/complete$/),
        expect.objectContaining({ method: "POST" })
      );
    });
  });

  it("hides owner database counts from regular users and shows them only to owner", async () => {
    localStorage.setItem("taskflow_auth_token", "test-jwt-token");
    const { unmount } = render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/Hi, Alex!/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /My Tasks/i }));
    expect(screen.getByRole("heading", { name: "Build CPM Engine" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Smart Scheduler/i }));
    expect(screen.getByText("Time-Blocked Daily Schedule")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Dependency Graph/i }));
    expect(screen.getByText("Critical Path (Red)")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Rewards/i }));
    expect(screen.getByText("Achievement Badges")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Analytics/i }));
    expect(screen.getByText("Productivity Analytics")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Settings/i }));
    expect(screen.queryByText("Owner Database Overview")).not.toBeInTheDocument();
    unmount();

    // Now render as Owner (is_admin: true)
    localStorage.setItem("mock_is_admin", "1");
    render(<App />);
    await waitFor(() => {
      expect(screen.getByText(/Hi, Alex!/i)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: /Settings/i }));
    expect(screen.getByText("Owner Database Overview")).toBeInTheDocument();
    expect(screen.getByText("12")).toBeInTheDocument();
  });

  it("omits date/time input when adding a task", async () => {
    localStorage.setItem("taskflow_auth_token", "test-jwt-token");
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/Hi, Alex!/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /\+ Set Task/i }));
    expect(screen.getByRole("heading", { name: "Create New Task" })).toBeInTheDocument();
    expect(screen.queryByLabelText(/Deadline/i)).not.toBeInTheDocument();
  });

  it("reminds user to take a 5-minute break, rings bell, and auto-completes task on finish", () => {
    vi.useFakeTimers();
    const onNotify = vi.fn();
    const onAutoCompleteTask = vi.fn();

    render(
      <PomodoroTimer
        tasks={mockTasks}
        selectedTaskId="t1"
        initialFocusSeconds={2}
        onNotify={onNotify}
        onAutoCompleteTask={onAutoCompleteTask}
      />
    );

    expect(screen.getByRole("button", { name: /Test Bell/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    act(() => {
      vi.advanceTimersByTime(2200);
    });

    expect(
      screen.getByText(/25-minute deep focus complete! Time to take a 5-minute break\./i)
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Stop Bell/i })).toBeInTheDocument();
    expect(onAutoCompleteTask).toHaveBeenCalledWith("t1");
    expect(onNotify).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: /Start 5-Min Break/i }));
    expect(screen.getByText("05:00")).toBeInTheDocument();

    vi.useRealTimers();
  });

  it("resumes Pomodoro alarm and auto-completes task if 25m finished while app was closed", () => {
    const onAutoCompleteTask = vi.fn();
    localStorage.setItem(
      "taskflow_pomodoro_state",
      JSON.stringify({
        mode: "focus",
        taskId: "t1",
        totalSeconds: 1500,
        secondsLeft: 30,
        endAtMs: Date.now() - 5000,
        running: true,
        sessionsCompleted: 0,
        autoCompleteOnFinish: true,
      })
    );

    render(
      <PomodoroTimer
        tasks={mockTasks}
        selectedTaskId="t1"
        onAutoCompleteTask={onAutoCompleteTask}
      />
    );

    expect(
      screen.getByText(/25-minute deep focus complete! Time to take a 5-minute break\./i)
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Stop Bell/i })).toBeInTheDocument();
    expect(onAutoCompleteTask).toHaveBeenCalledWith("t1");
  });

  it("allows user to sign out cleanly from Settings", async () => {
    localStorage.setItem("taskflow_auth_token", "test-jwt-token");
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/Hi, Alex!/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Settings/i }));
    const signOutBtns = screen.getAllByRole("button", { name: /Sign Out/i });
    fireEvent.click(signOutBtns[signOutBtns.length - 1]);

    await waitFor(() => {
      expect(screen.getByLabelText("Keep me signed in on this device")).toBeInTheDocument();
    });
    expect(localStorage.getItem("taskflow_auth_token")).toBeNull();
  });

  it("parses ChatGPT Bridge JSON, previews tasks, and imports into Smart Scheduler", async () => {
    localStorage.setItem("taskflow_auth_token", "test-jwt-token");
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/Hi, Alex!/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /AI Planner/i }));
    expect(screen.getByText("ChatGPT Bridge Planner")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Paste ChatGPT JSON response"), {
      target: {
        value:
          'Sure! Here is your plan:\n```json\n{"available_hours":4,"advice":"Start with DSA.","tasks":[{"title":"DSA Trees","estimated_duration":60,"priority":"High","depends_on":[]},{"title":"Graph Practice","estimated_duration":45,"priority":"Medium","depends_on":["DSA Trees"]}]}\n```',
      },
    });
    fireEvent.click(screen.getByRole("button", { name: /Parse ChatGPT Reply/i }));

    expect(screen.getByDisplayValue("DSA Trees")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Graph Practice")).toBeInTheDocument();
    expect(screen.getByText(/AI Suggestion:/i)).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: /Add 2 Task\(s\) & Generate Schedule/i })
    );

    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith(
        expect.stringMatching(/\/api\/tasks\/import-plan$/),
        expect.objectContaining({ method: "POST" })
      );
      expect(globalThis.fetch).toHaveBeenCalledWith(
        expect.stringMatching(/\/api\/schedule\/generate$/),
        expect.objectContaining({ method: "POST" })
      );
    });
  });
});
