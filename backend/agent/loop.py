"""The agent loop: the whole "agent" part of the project is this one function.

    1. Send the conversation to the model.
    2. If the model asked for tools, run them and send back the results.
    3. If it answered with plain text instead, it has decided it is done.
    4. Stop anyway after max_steps, so a confused model can't loop forever.

The model decides which tool to call, with what arguments, and when to stop.
Our code only decides which tools exist and enforces the limits.
"""

from collections.abc import Callable
from dataclasses import dataclass, field

from backend.agent.llm import LLM
from backend.agent.tools import StudyTools


@dataclass
class Step:
    tool: str
    args: dict
    result: dict


@dataclass
class AgentRun:
    final_text: str
    steps: list[Step] = field(default_factory=list)
    stop_reason: str = "done"  # "done" or "max_steps"
    model_turns: int = 0
    usage: dict = field(default_factory=dict)  # token counts, when the model reports them


def run_agent(llm: LLM, tools: StudyTools, user_message: str, max_steps: int = 20,
              on_step: Callable[[Step], None] | None = None) -> AgentRun:
    run = AgentRun(final_text="")
    llm.start(user_message)

    for _ in range(max_steps):
        reply = llm.step()
        run.model_turns += 1

        if not reply.tool_calls:
            run.final_text = reply.text
            break

        results = []
        for call in reply.tool_calls:
            result = tools.call(call.name, call.args)
            step = Step(call.name, call.args, result)
            run.steps.append(step)
            if on_step:
                on_step(step)
            results.append((call, result))
        llm.add_tool_results(results)
    else:  # the for loop ran out without a break
        run.stop_reason = "max_steps"

    run.usage = dict(getattr(llm, "usage", {}))
    return run
