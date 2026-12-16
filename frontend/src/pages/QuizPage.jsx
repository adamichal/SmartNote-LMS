import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { createQuiz, gradeQuizAnswer } from "../api/client";
import { Alert, Badge, Button, Card, Icon, PageHeader, Skeleton } from "../components/ui";

const VERDICTS = {
  correct: { label: "נכון", tone: "success" },
  partial: { label: "חלקי", tone: "warning" },
  incorrect: { label: "לא נכון", tone: "danger" },
};

const TOOL_LABELS = {
  list_lectures: "עבר על רשימת ההרצאות",
  search_notes: "חיפש במחברות",
  read_section: "קרא קטע",
  add_question: "הוסיף שאלה",
  submit_grade: "נתן ציון",
};

function lectureLabel(lectureId) {
  return lectureId.replace(/^\d+_/, "").replace(/_/g, " ");
}

/** What the agent did, step by step: the tools it chose and whether each call succeeded. */
function AgentSteps({ steps }) {
  if (!steps?.length) return null;
  return (
    <details className="mt-4 text-sm text-slate-500">
      <summary className="cursor-pointer select-none hover:text-brand-700">
        מה הסוכן עשה ({steps.length} צעדים)
      </summary>
      <ol className="mt-2 space-y-1 pe-1">
        {steps.map((step, i) => (
          <li key={i} className="flex items-start gap-2">
            <Icon name={step.ok ? "check" : "x"} size={14}
              className={step.ok ? "mt-0.5 shrink-0 text-emerald-600" : "mt-0.5 shrink-0 text-red-500"} />
            <span>
              {TOOL_LABELS[step.tool] || step.tool}
              {!step.ok && " (נדחה, ותיקן את עצמו)"}
              <span className="ms-2 font-mono text-xs text-slate-400" dir="auto">{step.detail}</span>
            </span>
          </li>
        ))}
      </ol>
    </details>
  );
}

function SourceQuote({ courseName, lectureId, title, quote }) {
  return (
    <blockquote className="mt-3 rounded-xl border-s-4 border-gold-400 bg-gold-50 px-4 py-3 text-sm text-slate-700">
      <p>״{quote}״</p>
      <Link
        to={`/courses/${encodeURIComponent(courseName)}/lectures/${encodeURIComponent(lectureId)}/notebook`}
        className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline"
      >
        <Icon name="notebook" size={12} />
        {lectureLabel(lectureId)} · {title}
      </Link>
    </blockquote>
  );
}

/** One question. Its answer and grade live in QuizPage, so going back to a question keeps them. */
function QuestionCard({ courseName, index, total, question, answer, onAnswer, grade, onGraded }) {
  const [grading, setGrading] = useState(false);
  const [error, setError] = useState("");
  const [showAnswer, setShowAnswer] = useState(false);

  async function handleCheck() {
    setGrading(true);
    setError("");
    try {
      const result = await gradeQuizAnswer(courseName, {
        question: question.question,
        answer,
        lectureId: question.lecture_id,
      });
      onGraded(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setGrading(false);
    }
  }

  const verdict = grade?.verdict && VERDICTS[grade.verdict];

  return (
    <Card className="p-6">
      <div className="flex items-center justify-between gap-2">
        <Badge tone="brand">שאלה {index + 1} מתוך {total}</Badge>
        {verdict && <Badge tone={verdict.tone} dot>{verdict.label}</Badge>}
      </div>
      <h2 className="mt-4 text-lg font-semibold text-slate-900">{question.question}</h2>

      <textarea
        value={answer}
        onChange={(e) => onAnswer(e.target.value)}
        disabled={!!grade}
        rows={4}
        placeholder="התשובה שלך..."
        className="mt-4 w-full rounded-xl border border-slate-200 bg-white p-3 text-sm focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100 disabled:bg-slate-50"
      />

      {error && <Alert tone="error" className="mt-3">{error}</Alert>}

      {!grade ? (
        <div className="mt-3 flex gap-2">
          <Button variant="primary" icon="check" onClick={handleCheck} loading={grading} disabled={!answer.trim()}>
            {grading ? "בודקת מול המחברות..." : "בדקי אותי"}
          </Button>
          <Button variant="ghost" onClick={() => setShowAnswer((v) => !v)}>
            {showAnswer ? "הסתר תשובה" : "הצג תשובה"}
          </Button>
        </div>
      ) : (
        <div className="mt-4">
          <p className="text-sm text-slate-800">{grade.feedback}</p>
          {grade.quote && (
            <SourceQuote courseName={courseName} lectureId={grade.section_id.split("#")[0]}
              title={grade.section_title} quote={grade.quote} />
          )}
          <AgentSteps steps={grade.steps} />
        </div>
      )}

      {(showAnswer || grade) && (
        <div className="mt-4 rounded-xl bg-slate-50 p-4 text-sm">
          <p className="font-medium text-slate-700">תשובה מלאה</p>
          <p className="mt-1 whitespace-pre-line text-slate-700">{question.answer}</p>
          <SourceQuote courseName={courseName} lectureId={question.lecture_id}
            title={question.section_title} quote={question.quote} />
        </div>
      )}
    </Card>
  );
}

export default function QuizPage() {
  const { courseName } = useParams();
  const [searchParams] = useSearchParams();
  const decodedCourse = decodeURIComponent(courseName);
  const lectureId = searchParams.get("lecture");

  const [topic, setTopic] = useState("");
  const [count, setCount] = useState(3);
  const [quiz, setQuiz] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [current, setCurrent] = useState(0);
  const [answers, setAnswers] = useState({}); // question index -> typed answer
  const [grades, setGrades] = useState({}); // question index -> grade response

  async function handleCreate(e) {
    e.preventDefault();
    setLoading(true);
    setError("");
    setQuiz(null);
    setAnswers({});
    setGrades({});
    setCurrent(0);
    try {
      setQuiz(await createQuiz(decodedCourse, { topic, nQuestions: count, lectureId }));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const questions = quiz?.questions || [];
  const done = questions.length > 0 && Object.keys(grades).length === questions.length;
  const tally = Object.values(grades).reduce(
    (acc, g) => ({ ...acc, [g.verdict || "none"]: (acc[g.verdict || "none"] || 0) + 1 }), {});

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        back={lectureId
          ? { to: `/courses/${encodeURIComponent(decodedCourse)}/lectures/${encodeURIComponent(lectureId)}/notebook`, label: lectureLabel(lectureId) }
          : { to: `/courses/${encodeURIComponent(decodedCourse)}`, label: decodedCourse }}
        title="בחני אותי"
        subtitle={lectureId
          ? `בוחן על ההרצאה "${lectureLabel(lectureId)}", מתוך המחברת שלך`
          : "בוחן מתוך המחברות שלך. כל שאלה מבוססת על ציטוט מהחומר."}
      />

      <Card className="p-6">
        <form onSubmit={handleCreate} className="flex flex-wrap items-end gap-3">
          <label className="min-w-0 flex-1 text-sm">
            <span className="font-medium text-slate-700">נושא {lectureId && "(לא חובה)"}</span>
            <input
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder={lectureId ? "כל ההרצאה" : "למשל: ניהול סיכונים"}
              className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100"
            />
          </label>
          <label className="text-sm">
            <span className="font-medium text-slate-700">מספר שאלות</span>
            <select
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
              className="mt-1 h-10 rounded-lg border border-slate-200 bg-white px-3"
            >
              {[3, 5, 8].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <Button type="submit" variant="primary" icon="sparkles" loading={loading}
            disabled={!lectureId && !topic.trim()}>
            {quiz ? "בוחן חדש" : "צרי בוחן"}
          </Button>
        </form>
      </Card>

      {error && <Alert tone="error" className="mt-6">{error}</Alert>}

      {loading && (
        <div className="mt-6 space-y-3">
          <p className="text-sm text-slate-500">הסוכן מחפש במחברות ובונה שאלות. זה לוקח בדרך כלל עד דקה.</p>
          <Skeleton className="h-40 w-full" />
        </div>
      )}

      {quiz && !loading && questions.length === 0 && (
        <Alert tone="warning" className="mt-6">
          {quiz.message || "לא נמצא חומר על הנושא הזה במחברות."}
        </Alert>
      )}

      {questions.length > 0 && !loading && (
        <div className="mt-6 space-y-4">
          <QuestionCard
            key={`${current}-${questions[current].question}`}
            courseName={decodedCourse}
            index={current}
            total={questions.length}
            question={questions[current]}
            answer={answers[current] || ""}
            onAnswer={(text) => setAnswers((a) => ({ ...a, [current]: text }))}
            grade={grades[current] || null}
            onGraded={(result) => setGrades((g) => ({ ...g, [current]: result }))}
          />
          <div className="flex items-center justify-between">
            <Button variant="ghost" icon="arrowRight" disabled={current === 0}
              onClick={() => setCurrent((c) => c - 1)}>
              הקודמת
            </Button>
            <Button variant="secondary" disabled={current === questions.length - 1}
              onClick={() => setCurrent((c) => c + 1)}>
              הבאה
              <Icon name="arrowLeft" size={16} />
            </Button>
          </div>
          {done && (
            <Card className="p-6 text-center">
              <p className="font-semibold text-slate-900">סיימת את הבוחן</p>
              <div className="mt-3 flex justify-center gap-2">
                {Object.entries(VERDICTS).map(([key, v]) => (
                  <Badge key={key} tone={v.tone}>{v.label}: {tally[key] || 0}</Badge>
                ))}
              </div>
            </Card>
          )}
          <AgentSteps steps={quiz.steps} />
        </div>
      )}
    </div>
  );
}
