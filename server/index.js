// server/index.js
require('dotenv').config();
const express = require('express');
const fetch = require('node-fetch');
const { create, all } = require('mathjs');
const cors = require('cors');

const math = create(all);
const app = express();
app.use(cors());
app.use(express.json());

const NEWTON_BASE = 'https://newton.now.sh/api/v2';

// Helper: call Newton API endpoint (operation like 'simplify','solve','derive','integrate','tangent')
async function callNewton(op, expr) {
  const url = `${NEWTON_BASE}/${op}/${encodeURIComponent(expr)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Newton error ${res.status}`);
  return res.json(); // Newton returns { operation, expression, result, steps? }
}

app.post('/api/solve', async (req, res) => {
  // payload: { input: "solve x^2-4x+3=0", mode: "auto" }
  try {
    const { input } = req.body;
    if (!input) return res.status(400).json({ error: 'No input' });

    // Try to decide operation:
    const normalized = input.trim().toLowerCase();

    // Basic heuristics
    if (normalized.startsWith('solve') || normalized.includes('=') && /solve|root|roots/.test(normalized)) {
      // ask Newton to solve
      // Remove leading 'solve' if present
      const expr = normalized.replace(/^solve\s*/, '');
      const body = await callNewton('solve', expr);
      return res.json({ source: 'newton', body });
    }

    // derivatives/integrals
    if (normalized.includes('deriv') || normalized.includes('derivative') || normalized.startsWith('d/dx') || normalized.includes("d/dx")) {
      // extract expression after word derivative or derivative of ...
      const expr = normalized.replace(/.*deriv(ative)?\s*of\s*/,'').replace(/d\/dx\s*/,'');
      const body = await callNewton('derive', expr);
      return res.json({ source: 'newton', body });
    }
    if (normalized.includes('integral') || normalized.includes('integrate') || normalized.startsWith('∫')) {
      const expr = normalized.replace(/.*integrat(e|ion)\s*of\s*/,'');
      const body = await callNewton('integrate', expr);
      return res.json({ source: 'newton', body });
    }

    // fallback: try simplify via Newton, else evaluate with mathjs
    try {
      const body = await callNewton('simplify', input);
      return res.json({ source: 'newton', body });
    } catch(e) {
      // fallback evaluate numeric with mathjs
      try {
        const result = math.evaluate(input);
        return res.json({ source: 'mathjs', body: { result: String(result) }});
      } catch(err) {
        return res.status(400).json({ error: 'Could not parse expression' });
      }
    }
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message || 'server error' });
  }
});

// optional: symbolic local solve using mathjs (simple)
app.post('/api/eval', (req, res) => {
  const { expr } = req.body;
  try {
    const value = math.evaluate(expr);
    res.json({ result: value });
  } catch (err) {
    res.status(400).json({ error: 'Invalid expression' });
  }
});

// small quiz generator
app.get('/api/quiz/:level', (req, res) => {
  const level = req.params.level || 'easy';
  const quiz = [];
  if (level === 'easy') {
    for (let i=0;i<5;i++){
      const a = Math.floor(Math.random()*12)+1;
      const b = Math.floor(Math.random()*12)+1;
      quiz.push({ q:`${a} * ${b}`, a, b, answer: a*b });
    }
  } else if (level === 'medium') {
    for (let i=0;i<6;i++){
      // quadratics: ax^2+bx+c=0 with integer roots
      const r1 = Math.floor(Math.random()*10)-4;
      const r2 = Math.floor(Math.random()*10)-4;
      const a = 1;
      const b = -(r1 + r2);
      const c = r1 * r2;
      quiz.push({ q:`Solve: ${a}x^2 + ${b}x + ${c} = 0`, roots:[r1,r2] });
    }
  } else { // hard
    for (let i=0;i<5;i++){
      const ang = [30,45,60,90][Math.floor(Math.random()*4)];
      quiz.push({ q:`Compute derivative of sin(x) * cos(x)`, note:'Use product rule, trigonometric identities' });
    }
  }
  res.json({ level, quiz });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, ()=> console.log(`Math-buddy server running on ${PORT}`));
