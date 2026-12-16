"""A thin wrapper around the Gemini API.

The agent loop only needs three things from a model: start a conversation,
take the next step, and receive tool results. Keeping that interface small
means the loop doesn't know about Gemini at all, and tests can swap in a
scripted fake model (see tests/test_agent.py).
"""

from dataclasses import dataclass, field
from typing import Protocol


@dataclass
class ToolCall:
    name: str
    args: dict
    id: str | None = None


@dataclass
class LLMReply:
    text: str
    tool_calls: list[ToolCall] = field(default_factory=list)


class LLM(Protocol):
    def start(self, user_message: str) -> None: ...
    def step(self) -> LLMReply: ...
    def add_tool_results(self, results: list[tuple[ToolCall, dict]]) -> None: ...


class GeminiLLM:
    """Gemini with function calling, where WE run the tools (not the SDK)."""

    def __init__(self, system_prompt: str, tool_declarations: list[dict],
                 model: str | None = None, temperature: float = 0.3):
        from google.genai import types

        from backend.services.ai.gemini_utils import get_client, resolve_gemini_model

        self.types = types
        self.client = get_client()
        self.model = model or resolve_gemini_model()
        self.config = types.GenerateContentConfig(
            system_instruction=system_prompt,
            temperature=temperature,
            tools=[types.Tool(function_declarations=[
                types.FunctionDeclaration(
                    name=d["name"],
                    description=d["description"],
                    parameters_json_schema=d["parameters"],
                )
                for d in tool_declarations
            ])],
            # The SDK can call Python functions for us. We turn that off so
            # the loop (and its step limit, logging and checks) stays ours.
            automatic_function_calling=types.AutomaticFunctionCallingConfig(disable=True),
        )
        self.history = []
        self.usage = {"input_tokens": 0, "output_tokens": 0}

    def start(self, user_message: str) -> None:
        self.history = [self.types.Content(
            role="user", parts=[self.types.Part.from_text(text=user_message)])]

    def step(self) -> LLMReply:
        response = self.client.models.generate_content(
            model=self.model, contents=self.history, config=self.config)
        if response.usage_metadata:
            self.usage["input_tokens"] += response.usage_metadata.prompt_token_count or 0
            self.usage["output_tokens"] += response.usage_metadata.candidates_token_count or 0

        content = response.candidates[0].content if response.candidates else None
        if content is None or not content.parts:
            return LLMReply(text="")
        # Keep the model's turn exactly as returned (it may carry thought signatures).
        self.history.append(content)
        text = "".join(p.text for p in content.parts if p.text and not p.thought)
        calls = [ToolCall(fc.name, dict(fc.args or {}), fc.id)
                 for fc in (response.function_calls or [])]
        return LLMReply(text=text, tool_calls=calls)

    def add_tool_results(self, results: list[tuple[ToolCall, dict]]) -> None:
        # Each result is tagged with the id of the call it answers.
        parts = [
            self.types.Part(function_response=self.types.FunctionResponse(
                id=call.id, name=call.name, response=result))
            for call, result in results
        ]
        self.history.append(self.types.Content(role="user", parts=parts))
