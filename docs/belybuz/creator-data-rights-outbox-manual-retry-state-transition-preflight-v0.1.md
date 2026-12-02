# Manual retry state-transition preflight v0.2

Pure state-transition candidate validation. It snapshots exact scope and transition descriptors, enforces the finite transition graph, time window and elevated role for queueing. It never advances durable state, authenticates the actor, schedules a retry or executes work.
