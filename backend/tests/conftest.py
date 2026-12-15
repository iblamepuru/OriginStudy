import os

os.environ.setdefault("DATABASE_URL", "sqlite:///./test_twin.db")
os.environ.setdefault("WRITE_RATE_PER_MIN", "100000")     # the rate limit itself is tested with its own bucket
