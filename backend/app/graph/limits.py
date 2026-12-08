"""Every number that limits a run lives here. Change limits here, nowhere else."""

# Retry caps (the four pillars: these are never removed)
MAX_REPRO_RETRIES = 3  # Tester phase 1 tries to write a failing repro test
MAX_PATCH_RETRIES = 3  # Coder tries per full loop
MAX_FULL_LOOPS = 2  # times the Researcher may give a NEW hypothesis

# Diff guardrail
MAX_DIFF_FILES = 3
MAX_DIFF_CHANGED_LINES = 50

# LangGraph stops a run after this many steps (worst case Graph 2 needs about 60)
GRAPH_RECURSION_LIMIT = 150

# Budget per issue
JOB_TIME_LIMIT_SECONDS = 20 * 60
JOB_TOKEN_BUDGET = 400_000

# Sandbox (Docker) limits
SANDBOX_MEMORY = "1g"
SANDBOX_CPUS = 1.0
SANDBOX_PIDS = 256
SANDBOX_INSTALL_TIMEOUT_SECONDS = 600
SANDBOX_TEST_TIMEOUT_SECONDS = 300
SANDBOX_MAX_LOG_CHARS = 200_000

# Researcher
LOW_CONFIDENCE = 0.5  # below this, the chat asks the user before planning
MAX_SUSPECT_FILES = 5
RESEARCHER_MAX_TOOL_CALLS = 12  # tool calls before the Researcher must give its answer

# Chat
CHAT_HISTORY_MESSAGES = 12  # last N chat messages sent to the model
