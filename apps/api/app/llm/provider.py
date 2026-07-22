import json
from abc import ABC, abstractmethod
from typing import AsyncGenerator, Dict, Any, List
from groq import AsyncGroq
from app.core.config import settings

class LLMProvider(ABC):
    @abstractmethod
    async def generate_json(self, prompt: str, system_prompt: str = None, model: str = None) -> Dict[str, Any]:
        """Generate structured JSON response from the LLM."""
        pass
        
    @abstractmethod
    async def generate_stream(self, messages: List[Dict[str, str]], system_prompt: str = None, model: str = None) -> AsyncGenerator[str, None]:
        """Stream token-by-token text response from the LLM."""
        pass

class GroqProvider(LLMProvider):
    def __init__(self):
        self.client = AsyncGroq(api_key=settings.GROQ_API_KEY)
        self.default_large_model = "llama-3.3-70b-versatile"
        self.default_fast_model = "llama-3.1-8b-instant"
        
    async def generate_json(self, prompt: str, system_prompt: str = None, model: str = None) -> Dict[str, Any]:
        use_model = model or self.default_fast_model
        
        messages = []
        if system_prompt:
            messages.append({"role": "system", "content": system_prompt})
        messages.append({"role": "user", "content": prompt})
        
        try:
            # We enforce JSON response from Groq
            response = await self.client.chat.completions.create(
                model=use_model,
                messages=messages,
                response_format={"type": "json_object"},
                temperature=0.2,
                max_tokens=4096
            )
            content = response.choices[0].message.content.strip()
            # Clean markdown codeblocks if present
            if content.startswith("```"):
                content = content.split("```")[1]
                if content.startswith("json"):
                    content = content[4:]
                content = content.strip()
            return json.loads(content)
        except Exception as e:
            print(f"Model {use_model} note ({e}). Retrying with fallback model {self.default_large_model}...")
            try:
                response = await self.client.chat.completions.create(
                    model=self.default_large_model,
                    messages=messages,
                    response_format={"type": "json_object"},
                    temperature=0.2,
                    max_tokens=4096
                )
                content = response.choices[0].message.content.strip()
                if content.startswith("```"):
                    content = content.split("```")[1]
                    if content.startswith("json"):
                        content = content[4:]
                    content = content.strip()
                return json.loads(content)
            except Exception as fallback_err:
                print(f"Fallback model also failed: {fallback_err}")
                
                # Check target structure to return safe, formatted schema fallbacks
                if "chapters" in prompt:
                    return {
                        "title": "Course Syllabus",
                        "description": "Custom course syllabus generated from document.",
                        "difficulty": "Intermediate",
                        "est_time_minutes": 90,
                        "objectives": ["Study the core textbook materials"],
                        "prerequisites": [],
                        "chapters": [
                            {
                                "title": "Chapter 1: Core Fundamentals",
                                "topics": [
                                    {
                                        "title": "Introduction to Concepts",
                                        "lessons": [
                                            { "title": "Overview of key chapters" }
                                        ]
                                    }
                                ]
                            }
                        ]
                    }
                elif "content_md" in prompt:
                    return {
                        "content_md": "# Concept Overview\n\nThe LLM service was temporarily unable to generate the full lesson details. Please check your API key status on Groq.",
                        "key_takeaways": ["Review API connection settings"],
                        "notes": "Verify your Groq credentials.",
                        "examples": ["Ensure internet connectivity is active."],
                        "summary": "Service query timeout."
                    }
                elif "questions" in prompt:
                    return {
                        "questions": [
                            {
                                "id": "tf_err",
                                "type": "true_false",
                                "question": "The course content generator requires a valid Groq API Key. True or False?",
                                "answer": "True",
                                "explanation": "Please define GROQ_API_KEY in your env file to proceed."
                            }
                        ]
                    }
                raise fallback_err
        
    async def generate_stream(self, messages: List[Dict[str, str]], system_prompt: str = None, model: str = None) -> AsyncGenerator[str, None]:
        use_model = model or self.default_large_model
        
        chat_messages = []
        if system_prompt:
            chat_messages.append({"role": "system", "content": system_prompt})
        chat_messages.extend(messages)
        
        stream = await self.client.chat.completions.create(
            model=use_model,
            messages=chat_messages,
            stream=True,
            temperature=0.7
        )
        
        async for chunk in stream:
            token = chunk.choices[0].delta.content
            if token:
                yield token

# Factory function to get LLM provider based on config
def get_llm_provider() -> LLMProvider:
    return GroqProvider()
