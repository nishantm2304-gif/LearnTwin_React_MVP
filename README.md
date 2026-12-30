# LearnTwin React MVP

## Run locally
1. Install dependencies with `npm install`.
2. Create a local `.env` file and add the API keys you want to use. Never put real credentials in `.env.example`, frontend code, or chat.
3. In one terminal, run `npm run api`.
4. In a second terminal, run `npm run dev`.
5. Open the Vite URL (usually `http://localhost:5173`).

AI keys are read only by the Node server: `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `OPENROUTER_API_KEY`, `TOGETHER_API_KEY`, and `PERPLEXITY_API_KEY`. The tutor tries configured providers in this order: Gemini, Groq, OpenAI, Anthropic, OpenRouter, Together, then Perplexity. A later provider can receive the same prompt if an earlier provider fails, so configure only providers you are comfortable using and check their usage pricing. Optional model overrides are `GEMINI_MODEL`, `GROQ_MODEL`, `OPENAI_MODEL`, `ANTHROPIC_MODEL`, `OPENROUTER_MODEL`, `TOGETHER_MODEL`, and `PERPLEXITY_MODEL`.

To enable Supabase progress sync, set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (or their `VITE_`-prefixed equivalents) in `.env`, enable anonymous sign-ins in Supabase Auth, and run [`supabase/migrations/202605190001_student_progress.sql`](./supabase/migrations/202605190001_student_progress.sql) in the Supabase SQL editor. This stores anonymous quiz best score and attempt count with row-level security. Never use a Supabase service-role key in the browser.

## Included
- Responsive student dashboard
- Sample course cards, search, progress, weekly activity and goals
- Multi-provider AI tutor with ordered fallback and English, Hindi and Gujarati responses
- Anonymous Supabase quiz-progress sync with row-level security
- Three-question practice quiz
- Server-side request validation, timeout and per-IP rate limit

## Deployment notes
The frontend is served by Vite during development, which proxies `/api` to the local Node API on port 3001. For deployment, host the Node API separately, set the desired AI provider keys in the hosting provider's secret environment, bind it to the host/port provided by that platform, and route `/api/*` to that server. Supabase URL and anon key are public client configuration; enforce access with the provided RLS policy. Never expose AI keys or a Supabase service-role key in frontend code.

Course and activity data are still sample data. Quiz best score and attempt count are saved to Supabase only when configured and the database migration has been applied. Stripe, analytics, and advertising are not configured in this app.
