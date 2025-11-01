// server.js
// Usage: node server.js
const express = require('express');
const fetch = require('node-fetch'); // v2.x: npm i node-fetch@2
const cheerio = require('cheerio');   // npm i cheerio
const cors = require('cors');
const bodyParser = require('body-parser');

const app = express();
app.use(cors());
app.use(bodyParser.json());
app.use(express.static('public')); // serve index.html from ./public

const BASE_URL = 'https://mphc.gov.in/case-status';
const POST_URL = 'https://mphc.gov.in/php/hc/casestatus/casestatus_pro.php';

// constant fields similar to your Python COMMON
const COMMON = {
  id: 'GWL',
  opt: '1',
  lst_case: '52',
  alpha: 'TA',
  page: '1',
  flag: '1',
  s_ram: '211',
  code: '',
  a: '0.25929838553226675'
};

async function fetchCsrfAndPost(txtno, txtyear) {
  // 1) GET to obtain CSRF token
  const baseResp = await fetch(BASE_URL, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (node-fetch)',
      'Accept': 'text/html'
    },
    redirect: 'follow',
    timeout: 15000
  });
  const baseHtml = await baseResp.text();
  const $ = cheerio.load(baseHtml);
  const token = $('input[name="csrf_token"]').attr('value') || '';

  // 2) POST form data urlencoded
  const params = Object.assign({}, COMMON, {
    txtno: txtno,
    txtyear: txtyear,
    csrf_token: token
  });

  const formBody = Object.keys(params)
    .map(k => encodeURIComponent(k) + '=' + encodeURIComponent(params[k]))
    .join('&');

  const postResp = await fetch(POST_URL, {
    method: 'POST',
    headers: {
      'User-Agent': 'Mozilla/5.0 (node-fetch)',
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      'Referer': BASE_URL,
      'Origin': 'https://mphc.gov.in'
    },
    body: formBody,
    redirect: 'follow',
    timeout: 20000
  });

  const postHtml = await postResp.text();
  const $$ = cheerio.load(postHtml);

  function findValue(label) {
    // find <td> whose text contains label (case-insensitive) then take the next td
    const td = $$('td').filter(function () {
      return $$(this).text().toLowerCase().includes(label.toLowerCase());
    }).first();
    if (!td || td.length === 0) return '';
    const nxt = td.next('td');
    return nxt ? nxt.text().trim() : '';
  }

  const tentative = findValue('Tentative');
  const last_listed = findValue('Last Listed');
  return { tentative, last_listed, raw: postHtml.length > 0 ? undefined : null };
}

app.get('/api/case', async (req, res) => {
  const txtno = req.query.txtno;
  const txtyear = req.query.txtyear;
  if (!txtno || !txtyear) return res.status(400).json({ error: 'txtno and txtyear required' });

  try {
    const result = await fetchCsrfAndPost(txtno, txtyear);
    res.json({ txtno, txtyear, ...result });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: String(err) });
  }
});

// batch endpoint: queries a static list (like your CASES) or provided array
const CASES = [
  { txtno: "52232", txtyear: "2023" },
  { txtno: "37309", txtyear: "2019" },
  { txtno: "48150", txtyear: "2025" },
  { txtno: "48157", txtyear: "2025" }
];

app.get('/api/batch', async (req, res) => {
  try {
    const results = [];
    for (const c of CASES) {
      try {
        const r = await fetchCsrfAndPost(c.txtno, c.txtyear);
        results.push({ txtno: c.txtno, txtyear: c.txtyear, ...r });
      } catch (e) {
        results.push({ txtno: c.txtno, txtyear: c.txtyear, error: String(e) });
      }
    }
    res.json(results);
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
