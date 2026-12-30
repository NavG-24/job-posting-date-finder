// Pure logic: reads facts out of resume text and ranks job listings against them. No DOM or chrome.* use.
(function (root) {
  // [name shown, pattern]. Short or ambiguous names (C, R, Go) need stricter patterns.
  const SKILLS = [
    ['Python'], ['Java', /\bjava\b(?!\s*script)/i], ['JavaScript', /\bjavascript\b|\bjs\b/i], ['TypeScript'], ['C++', /\bc\+\+/i], ['C', /(?:^|[\s,(/])C(?=[\s,)/;]|$)(?!\s*\+\+)/m],
    ['C#', /\bc#/i], ['Go', /\bgolang\b|(?:^|[,(/]\s*)Go(?=\s*[,)/])/m], ['Rust'], ['Ruby'], ['Kotlin'], ['Swift', /\bSwift\b/], ['Scala', /\bscala\b/i], ['PHP'],
    ['R', /(?:^|[,(/]\s*)R(?=\s*[,)/]|$)/m], ['MATLAB'], ['SQL', /\bsql\b/i], ['HTML/CSS', /\bhtml\b|\bcss\b/i], ['Verilog', /\b(?:system)?verilog\b/i], ['VHDL'],
    ['React', /\breact(?:\.?js)?\b/i], ['Angular'], ['Vue', /\bvue(?:\.?js)?\b/i], ['Node.js', /\bnode(?:\.?js)\b/i], ['Flask'], ['Django'], ['FastAPI'], ['Spring', /\bspring boot\b/i], ['Streamlit'],
    ['REST APIs', /\brest(?:ful)?\s+api|\bapis?\b/i], ['GraphQL'], ['AWS'], ['Azure'], ['GCP', /\bgcp\b|google cloud/i], ['Docker'], ['Kubernetes', /\bkubernetes\b|\bk8s\b/i], ['Terraform'], ['CI/CD', /\bci\s*\/\s*cd\b/i],
    ['Linux'], ['Git', /\bgit\b/i], ['Agile'], ['Machine learning', /\bmachine learning\b|\bml\b/i], ['Deep learning', /\bdeep learning\b|\bneural net/i], ['PyTorch'], ['TensorFlow'], ['Computer vision', /\bcomputer[- ]vision\b/i],
    ['LLMs', /\bllms?\b|large language model/i], ['NLP', /\bnlp\b|natural language processing/i], ['Artificial intelligence', /\bartificial intelligence\b|\bai\b/i], ['Pandas'], ['NumPy'], ['Statistics', /\bstatistic/i],
    ['Spark', /\b(?:apache |py)spark\b/i], ['Snowflake'], ['Oracle', /\boracle\b/i], ['PostgreSQL', /\bpostgres/i], ['MongoDB'], ['Power BI'], ['Tableau'], ['Excel', /\bexcel\b(?!\s+(?:in|at))/i],
    ['Embedded systems', /\bembedded\b/i], ['Firmware'], ['RTOS', /\b(?:free)?rtos\b/i], ['Microcontrollers', /\bmicrocontrollers?\b|\brp2350\b|\bstm32\b|\besp32\b|\barduino\b/i], ['SPI', /\bspi\b/i], ['I2C', /\bi2c\b/i], ['UART'],
    ['FPGA', /\bfpgas?\b/i], ['Digital design', /\bdigital (?:logic )?design\b|\brtl\b/i], ['Circuits', /\bcircuits?\b/i], ['KiCad'], ['LTspice', /\blt\s?spice\b/i], ['PCB', /\bpcbs?\b/i], ['Signal processing', /\bdsp\b|signal processing/i],
    ['CAD', /\bcad\b|solidworks/i], ['Data structures', /\bdata structures\b/i], ['Object-oriented programming', /\boop\b|object[- ]oriented/i], ['Jira'],
  ].map(([name, re]) => ({ name, re: re || new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i') }));

  // What kind of role a title describes, and which resume skills support it
  const FIELDS = [
    { id: 'ml', label: 'AI and machine learning', title: /\b(?:machine learning|ml|ai|deep learning|computer vision|nlp|llm|applied scientist|perception|genai)\b/i,
      skills: ['Python', 'Machine learning', 'Artificial intelligence', 'LLMs', 'Computer vision', 'PyTorch', 'TensorFlow', 'NLP', 'Deep learning', 'Statistics'] },
    { id: 'embedded', label: 'Embedded and firmware', title: /\b(?:embedded|firmware|device driver|bsp|rtos)\b/i,
      skills: ['C', 'C++', 'Embedded systems', 'Firmware', 'Microcontrollers', 'SPI', 'I2C', 'UART', 'RTOS'] },
    { id: 'hardware', label: 'Hardware and chip design', title: /\b(?:hardware|fpga|asic|rtl|verification|silicon|soc|electrical|circuit|digital design|physical design|validation|signal processing|dsp)\b/i,
      skills: ['Verilog', 'VHDL', 'Digital design', 'FPGA', 'Circuits', 'KiCad', 'LTspice', 'PCB', 'Signal processing'] },
    { id: 'data', label: 'Data', title: /\b(?:data (?:scien\w+|analy\w+|engineer\w*|platform)|analytics|business intelligence|bi (?:developer|analyst|engineer))\b/i,
      skills: ['SQL', 'Python', 'R', 'Power BI', 'Snowflake', 'Tableau', 'Pandas', 'Statistics', 'Spark'] },
    { id: 'software', label: 'Software engineering', title: /\b(?:software|swe|sde|developer|programmer|full[- ]?stack|back[- ]?end|front[- ]?end|web|cloud|devops|site reliability|platform engineer|application engineer|python|java|c\+\+|mobile|ios|android)\b/i,
      skills: ['Python', 'Java', 'C++', 'JavaScript', 'TypeScript', 'React', 'SQL', 'REST APIs', 'Git', 'Flask', 'Data structures', 'Object-oriented programming', 'Azure', 'AWS'] },
    { id: 'product', label: 'Product and program', title: /\b(?:product manage\w*|program manage\w*|project manage\w*|product analyst|apm|tpm)\b/i, skills: ['Agile', 'Jira', 'Product management', 'Excel'] },
    { id: 'quant', label: 'Quant and trading', title: /\b(?:quant\w*|trader|trading)\b/i, skills: ['Quantitative finance', 'Statistics', 'C++', 'R', 'PyTorch'] },
  ];

  const skillsIn = (text) => SKILLS.filter((s) => s.re.test(text || '')).map((s) => s.name);

  function fieldStrength(skills) {
    const have = new Set(skills);
    return Object.fromEntries(FIELDS.map((f) => [f.id, Math.min(1, f.skills.filter((s) => have.has(s)).length / Math.min(5, f.skills.length))]));
  }

  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const DATE = '(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?,?\\s+20\\d\\d|\\d{1,2}/20\\d\\d)';
  const RANGE = `[\\[(]?\\s*(${DATE})\\s*(?:[-–—]|to)\\s*(${DATE}|present|current|now|ongoing)\\s*[\\])]?`;
  const stamp = (s) => {
    const y = (s.match(/20\d\d/) || [])[0], m = /^\d/.test(s) ? parseInt(s, 10) : MONTHS.indexOf(s.slice(0, 3).toLowerCase()) + 1;
    return y && m ? `${y}-${String(m).padStart(2, '0')}` : '';
  };
  const BULLET = /^[•●▪◦‣∙·*-]\s*/;
  const TITLE = /\b(?:intern|engineer|developer|assistant|manager|analyst|staff|lead|leader|technician|specialist|consultant|researcher|tutor|associate|fellow|designer|scientist|coordinator|representative|president|programmer|administrator|director|officer|volunteer|mentor|instructor|co-?op|trainee|ambassador|treasurer|secretary|captain|cashier|server|barista)\b/i;
  const HEADING = /^(?:(?:professional|work|relevant|industry|other|leadership|campus|research|technical|additional|extracurricular|volunteer)\s+(?:& |and )?)*(experience|employment|work history|involvement|leadership|activities|education|projects?|certifications?|skills|awards|honou?rs|publications|coursework|summary|interests|volunteering)(?:\s*(?:&|and|\/)\s*[a-z ]+)?:?$/i;
  // Work history, newest first as the resume has it. Campus roles are listed too but left unticked.
  function readJobs(text) {
    const out = [];
    let section = '', head = [], job = null;
    const lines = String(text || '').split('\n').map((l) => l.trim()).filter(Boolean), range = new RegExp(RANGE, 'i');
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i], h = l.match(HEADING);
      if (h) { section = /experience|employment|work history/i.test(l) ? 'work' : /involvement|leadership|activities|volunteering/i.test(l) ? 'campus' : ''; head = []; job = null; continue; }
      if (!section) continue;
      const dates = l.match(range);
      if (dates) {
        const own = l.replace(dates[0], ' ').replace(/\s{2,}/g, ' ').replace(/[\s|,–—-]+$/, '').trim();
        let above = head.pop() || '';
        // Some resumes put the employer and dates first and the title on the next line
        if (!above && lines[i + 1] && !BULLET.test(lines[i + 1]) && !range.test(lines[i + 1]) && (TITLE.test(lines[i + 1]) || !TITLE.test(own))) above = lines[++i];
        let title = own, company = above;
        if (above && TITLE.test(above) && !TITLE.test(own)) [title, company] = [above, own];
        if (!above) { const m = own.match(/^(.+?)(?:\s+at\s+|\s[|–—-]\s|,\s)(.+)$/); if (m) [title, company] = TITLE.test(m[2]) && !TITLE.test(m[1]) ? [m[2], m[1]] : [m[1], m[2]]; }
        let place = '';
        const split = (s) => { const m = s.match(/^(.*?)\s*(?:\s[–—|-]\s|[–—|-]\s|,\s)\s*([A-Z][\w.' ]+,\s*[A-Z]{2}(?:,\s*[\w. ]+)?|Remote)$/); if (m) place = m[2]; return (m ? m[1] : s).replace(/\[([^\]]+)\]/g, '($1)').trim(); };
        company = split(company); title = split(title);
        const now = !/\d/.test(dates[2]);
        out.push(job = { use: section === 'work', title, company, location: place, from: stamp(dates[1]), to: now ? '' : stamp(dates[2]), current: now, about: '' });
        head = [];
      } else if (BULLET.test(l)) { if (job) job.about += `${job.about ? '\n' : ''}• ${l.replace(BULLET, '')}`; }
      // A line with no bullet is the next employer if dates follow it, otherwise the end of a wrapped line
      else if (job && job.about && (/^[a-z]|[.;,]$/.test(l) || !(lines[i + 1] && !BULLET.test(lines[i + 1]) && range.test(lines[i + 1])))) job.about += ` ${l}`;
      else head.push(l);
    }
    return out;
  }
  // Schools in the education section, each with its degree and dates
  function readEducation(text) {
    const out = [], range = new RegExp(RANGE, 'i'), single = new RegExp(DATE, 'i');
    let on = false, e = null;
    for (const l of String(text || '').split('\n').map((x) => x.trim()).filter(Boolean)) {
      const h = l.match(HEADING);
      if (h) { on = /education/i.test(l); e = null; continue; }
      if (!on) continue;
      const degree = (l.match(/\b(?:Bachelor|Master|Associate|Doctor)(?:'s|’s)?(?: of [A-Z][a-z]+(?: Science)?)?|\bPh\.?D\b|\b(?:B\.?S\.?E?|M\.?S\.?|B\.?A\.?|B\.?Tech)(?=[\s,.]|$)/) || [])[0];
      if (!BULLET.test(l) && /\b(?:university|college|institute|school|academy)\b/i.test(l) && !(e && !e.degree && degree)) {
        const school = l.replace(range, '').split(/\s+[-–—|,]\s*|-\s|,\s/)[0].replace(/[[(]?\s*$/, '').trim();
        out.push(e = { use: true, school, degree: '', major: '', gpa: '', from: '', to: '' });
      }
      if (!e) continue;
      if (degree && !e.degree && !BULLET.test(l)) {
        e.degree = degree;
        e.major = ((l.slice(l.indexOf(degree) + degree.length).match(/^\.?(?:'s)?(?: degree)?(?:\s*[-–—,:]\s*|\s+in\s+|\s+)([A-Z][A-Za-z&]+(?: (?:and|[A-Z&][A-Za-z]*)){0,4})/) || [])[1] || '').trim();
      }
      const g = l.match(/\bG\.?P\.?A\.?:?\s*([0-4]\.\d{1,2})/i); if (g && !e.gpa) e.gpa = g[1];
      const d = l.match(range), one = !d && l.match(single);
      if (d && !e.from) { e.from = stamp(d[1]); e.to = /\d/.test(d[2]) ? stamp(d[2]) : ''; }
      else if (one && !e.to && !BULLET.test(l)) e.to = stamp(one[0]);
    }
    return out;
  }
  // Skills for forms: the ones the resume's own skills section names come first
  function listed(text) {
    const own = (String(text).match(/\n\s*(?:technical )?skills\b[^\n]*\n([\s\S]*)$/i) || [])[1] || '', first = skillsIn(own);
    return [...first, ...skillsIn(text).filter((s) => !first.includes(s))].slice(0, 15);
  }
  // Best guesses to pre-fill the details form. The person checks them there before anything uses them.
  function readResume(text) {
    const t = String(text || ''), lines = t.split('\n').map((l) => l.trim()).filter(Boolean);
    const one = (re, g = 0) => (t.match(re) || [])[g] || '';
    const name = (lines[0] || '').split(/\s[|•]\s/)[0].trim();
    const words = /^[\p{L}.'’ -]{3,60}$/u.test(name) ? name.split(/\s+/) : [];
    const linkedin = one(/(?:www\.)?linkedin\.com\/in\/[\w%-]+/i), github = one(/github\.com\/[\w-]+/i);
    // Graduation: the later date of the range in the education section
    const edu = one(/\beducation\b[\s\S]{0,700}/i) || t;
    const grad = [...edu.split(/\n\s*(?:professional |work )?experience\b/i)[0].matchAll(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(20\d\d)\b/gi)]
      .map((m) => `${m[2]}-${String(MONTHS.indexOf(m[1].toLowerCase()) + 1).padStart(2, '0')}`).sort().pop() || '';
    const school = (edu.split('\n').map((l) => l.trim()).find((l) => /\b(?:university|college|institute|school)\b/i.test(l)) || '').split(/\s+[-–|,]\s*|-\s|,\s/)[0].trim();
    const starts = [...edu.split(/\n\s*(?:professional |work )?experience\b/i)[0].matchAll(new RegExp(RANGE, 'gi'))].map((m) => stamp(m[1])).filter(Boolean).sort();
    const citizen = /\b(?:u\.?s\.?|united states)\s+citizen\b/i.test(t);
    return {
      firstName: words[0] || '', lastName: words.length > 1 ? words[words.length - 1] : '',
      email: one(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/), phone: one(/(?:\+?\d{1,2}[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/).trim(),
      city: one(/\b[A-Z][A-Za-z.]+(?: [A-Z][A-Za-z.]+){0,2}, [A-Z]{2}\b/),
      country: /\b[A-Z][A-Za-z.]+, (?:A[KLRZ]|C[AOT]|D[CE]|FL|GA|HI|I[ADLN]|K[SY]|LA|M[ADEINOST]|N[CDEHJMVY]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY])\b/.test(t.slice(0, 400)) ? 'United States' : '',
      linkedin: linkedin && `https://${linkedin.replace(/^www\./i, 'www.')}`, github: github && `https://${github}`, website: '',
      school, degree: one(/\b(?:Bachelor|Master)(?:'s)?(?: of [A-Z][a-z]+)?|\bPh\.?D\b/), major: one(/\b(?:Bachelor|Master)[^\n]*?(?:\s[-–]\s|\bin\s|,\s)([A-Z][A-Za-z&]+(?: [A-Z&][A-Za-z]*){0,3})/, 1).trim(),
      gpa: one(/\bGPA:?\s*([0-4]\.\d{1,2})/i, 1), graduation: grad, schoolStart: starts[0] || '', jobs: readJobs(t), education: readEducation(t), skillList: listed(t).join(', '),
      // Only what the resume states. Anything else stays blank for the person to answer.
      authorized: citizen ? 'Yes' : '', sponsorship: citizen ? 'No' : '',
    };
  }

  const STATES = 'AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC'.split(' ').join('|');
  const STATE_NAMES = 'Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming';
  const US = new RegExp(`(?:^|[,\\s(-])(?:${STATES})(?=$|[\\s,;)-])|\\b(?:${STATE_NAMES}|United States|USA|NYC|SF|San Francisco|Los Angeles|Chicago|Boston|Seattle|Austin|Atlanta|Denver|San Diego|San Jose|Philadelphia|Dallas|Houston|Miami|Bay Area)\\b|\\bU\\.?S\\.?(?=$|[\\s,;)-])`);
  const NON_US = /\b(?:canada|uk|united kingdom|england|ireland|india|germany|france|spain|poland|netherlands|israel|singapore|australia|japan|china|brazil|mexico(?<!new mexico)|costa rica|philippines)\b|,\s*(?:ON|BC|QC|AB|CAN)\b/i;
  const inUS = (l) => US.test(l) && !NON_US.test(l);
  // Years a posting asks for: the highest minimum before any "preferred" section ("2-4 years" counts as 2)
  function yearsAsked(text) {
    const must = String(text || '').split(/\b(?:preferred (?:qualifications|skills|experience)|nice[- ]to[- ]haves?|bonus (?:points|skills|if)|pluses\b)/i)[0];
    const found = [];
    const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, ten: 10 };
    for (const line of must.replace(/\b(one|two|three|four|five|six|seven|eight|ten)(?=(?: \(\d+\))?\+? (?:or more )?years?\b)/gi, (w) => NUM[w.toLowerCase()]).split(/[\n;]|\.\s/)) {
      if (/in lieu|anniversary|years? old|vest(?:s|ing)\b|founded|for (?:over|more than)/i.test(line)) continue;
      const all = [...line.matchAll(/\b(\d{1,2})\s*(\+?)\s*(?:(?:-|–|to)\s*\d{1,2}\s*\+?\s*)?(?:years?|yrs?)\b/gi)].filter((m) => m[2] || /experien/i.test(line)).map((m) => +m[1]).filter((n) => n < 20);
      if (all.length) found.push(Math.min(...all)); // "BS and 4 years, or MS and 2 years" -> 2
    }
    return found.length ? Math.max(...found) : null;
  }
  const NOT_TECHNICAL = /\b(?:counsel|attorney|procurement|recruit\w*|sales|account (?:executive|manager)|marketing|business partner|copywriter|facilities|technician|talent (?:pool|community|network)|future opportunit\w+)\b/i;
  const TOO_SENIOR = /\b(?:senior|sr\.?|staff|principal|lead|manager|director|head of|vp|architect|experienced|mid[- ]level)\b|\b(?:engineer|developer|analyst|scientist) (?:iii|iv|3|4)\b/i;
  const ADVANCED = /\bph\.?\s?d\b|\bmasters?\b|\bmba\b|\bdoctoral\b|\bpost[- ]?doc/i;

  const HANDS_ON = /\b(?:engineer\w*|scientist|developer|programmer|research\w*|architect|analyst|swe|sde|intern|specialist|designer)\b/i;
  // "Program Manager, AI" is a program role, and "Policy Lead, AI" isn't an engineering one
  const fieldOf = (title) => { const f = FIELDS.find((x) => x.id === 'product' && x.title.test(title)) || FIELDS.find((x) => x.title.test(title)); return f && (f.id === 'product' || HANDS_ON.test(title)) ? f : null; };

  // Returns null when the job clearly doesn't fit, else {score 0-100, reasons, field}
  // The lowest GPA a posting accepts, and whether it only prefers it
  function gpaAsked(text) {
    const t = String(text || '').replace(/\(?(?:\bon |\bout of )?(?:\ba )?\b[45](?:\.0+)?[- ](?:point )?scale\)?/gi, ' '), G = 'g\\.?p\\.?a\\b\\.?|grade point average', N = '([2-4]\\.\\d{1,2})(?!\\d|\\s*(?:point )?scale)';
    const m = t.match(new RegExp(`(?:\\b(?:${G}))[^\\n.]{0,45}?${N}|\\b${N}\\s*(?:\\+|/\\s*4(?:\\.0+)?)?[^\\n.]{0,30}?\\b(?:${G})`, 'i'));
    if (!m) return null;
    return { min: +(m[1] || m[2]), preferred: /prefer|desired|ideal|nice to have|a plus/i.test(t.slice(Math.max(0, m.index - 40), m.index + m[0].length + 30)) };
  }
  function score(job, me, now = Date.now()) {
    const title = job.title || '', field = fieldOf(title);
    const wanted = (me.keywords || []).map((k) => k.trim().toLowerCase()).filter(Boolean);
    const hit = wanted.find((k) => title.toLowerCase().includes(k));
    if (!field && !hit) return null;
    if (me.fields && me.fields.length && !hit && !me.fields.includes(field.id)) return null;
    if (!hit && (NOT_TECHNICAL.test(title) || TOO_SENIOR.test(title.replace(/\b(?:product|program|project) manager\b/gi, '')))) return null;
    if (me.interns === false && /\b(?:intern(?:ship)?|co-?op)\b/i.test(title)) return null;
    const advanced = /master|ph\.?d|doctor/i.test(me.degree || '');
    if (!advanced && (ADVANCED.test(title) && !/\b(?:bs|bachelor)/i.test(title) || (job.degrees || []).length && !job.degrees.some((d) => /bachelor|associate/i.test(d)))) return null;
    const years = title.match(/\b20[23]\d\b/g), gradYear = (me.graduation || '').slice(0, 4);
    if (years && gradYear && !years.includes(gradYear)) return null;
    const needs = me.sponsorship === 'Yes', rule = job.sponsorship || '';
    if (needs && /does not offer|citizenship/i.test(rule)) return null;
    // A real posting date beats the day a list first showed the job
    const known = job.posted || job.created || job.listed;
    if (me.maxDays && (!known || now - known > me.maxDays * 864e5)) return null;
    let locs = job.locations || [];
    if (me.usOnly) locs = locs.filter(inUS);
    // "Remote in USA; United States" is a remote job, not an on-site one
    if (me.noRemote && locs.some((l) => /\bremote\b/i.test(l))) locs = locs.filter((l) => !/^\s*(?:united states|usa?)\s*$/i.test(l));
    if (me.noRemote) locs = locs.filter((l) => !/\bremote\b/i.test(l));
    if ((me.usOnly || me.noRemote) && !locs.length) return null;
    if (me.noRemote && /\bremote\b(?! sens)/i.test(title)) return null;
    if (!advanced && job.description && /\bph\.?\s?d\b|\bmaster/i.test(job.description) && !/\bb\.?\s?s\.?c?\b|\bbachelor|\bundergrad|\bb\.?tech\b|\bba\/bs\b/i.test(job.description)) return null;
    const asks = yearsAsked(job.description);
    if (/\bas (?:our|an?|the) (?:senior|staff|principal|lead)\b/i.test(job.description || '')) return null;
    if (me.maxYears != null && asks != null && asks > me.maxYears) return null;
    const gpa = gpaAsked(job.description), mineGpa = parseFloat(me.gpa);
    if (gpa && !gpa.preferred && mineGpa < gpa.min) return null;
    const remote = locs.some((l) => /remote/i.test(l));
    const places = (me.places || []).map((p) => p.trim().toLowerCase()).filter(Boolean);
    const near = locs.find((l) => places.some((p) => p === 'remote' ? /remote/i.test(l) : p.length === 2 ? new RegExp(`,\\s*${p}\\b`, 'i').test(l) : l.toLowerCase().includes(p)));
    if (places.length && !near) return null;

    const mine = new Set(me.skills || []), reasons = [];
    let n = field ? 45 * (me.strength || {})[field.id] || 0 : 20;
    if (field) reasons.push(field.label);
    if (hit) { n += 15; reasons.push(`Title has “${hit}”`); }
    if (/\b(?:new|recent|university|college)[- ]?(?:grad\w*)\b|\bentry[- ]level\b|\bassociate\b|\bjunior\b|\bgraduate\b|\bintern(?:ship)?\b|\b(?:engineer|developer|analyst|scientist) (?:i|1)\b|\bearly career\b/i.test(title)) n += 10;
    const asked = skillsIn(`${title}\n${job.description || ''}`), shared = asked.filter((s) => mine.has(s));
    if (job.description) {
      n += asked.length ? 30 * shared.length / Math.max(4, asked.length) : 0;
    } else n += Math.min(10, 5 * shared.length) + 8;
    if (/\b(?:ii|2)\b/i.test(title) && !/\b(?:i|1)\b/i.test(title)) n -= 10;
    if (asks) n -= 6 * asks; // allowed, but openings for new graduates come first
    if (/\b(?:currently pursuing|recent(?:ly)? grad\w*|new grad\w*|graduating (?:in|between|by))\b/i.test(job.description || '')) n += 8;
    if (near && !remote) n += 3;
    const age = known ? (now - known) / 864e5 : 30;
    n += age < 3 ? 12 : age < 7 ? 9 : age < 21 ? 5 : age < 45 ? 2 : -6;
    if (asks) reasons.push(`Asks for ${asks}+ ${asks === 1 ? 'year' : 'years'}`);
    if (gpa && !(mineGpa >= gpa.min)) reasons.push(`${gpa.preferred ? 'Prefers' : 'Asks for'} a ${gpa.min.toFixed(1)} GPA`);
    if (/\bclearance\b/i.test(job.description || '')) reasons.push('Mentions a security clearance');
    return { locations: locs, score: Math.max(1, Math.min(99, Math.round(n))), reasons, shared, missing: job.description ? asked.filter((s) => !mine.has(s)) : [], field: field && field.id };
  }

  // Same job in two lists, or listed twice, counts once
  const key = (j) => { try { const u = new URL(j.url); for (const p of [...u.searchParams.keys()]) if (/^(utm_|ref$|src$|source$)/i.test(p) || (p === 'gh_jid' && u.pathname.includes(u.searchParams.get(p)))) u.searchParams.delete(p); return (u.host.replace(/^(?:job-)?boards\.greenhouse/, 'boards.greenhouse') + u.pathname.replace(/\/(?:apply|application)?\/?$/, '') + u.search).toLowerCase(); } catch { return j.url; } };
  function rank(jobs, me, now) {
    const seen = new Set(), out = [];
    for (const j of jobs) {
      const k = key(j), twin = `${j.company}|${j.title}|${(j.locations || []).join()}`.toLowerCase();
      if (seen.has(k) || seen.has(twin)) continue;
      const s = score(j, me, now);
      if (!s) continue;
      seen.add(k).add(twin);
      out.push({ ...j, id: k, match: s });
    }
    return out.sort((a, b) => b.match.score - a.match.score || (b.listed || 0) - (a.listed || 0));
  }

  // The page that holds the application form, when it is not the job page itself
  function applyUrl(url) {
    const u = new URL(url);
    if (/^jobs\.(eu\.)?lever\.co$/.test(u.hostname) && /^\/[^/]+\/[0-9a-f-]{36}\/?$/i.test(u.pathname)) u.pathname = u.pathname.replace(/\/?$/, '/apply');
    if (u.hostname === 'jobs.ashbyhq.com' && /^\/[^/]+\/[0-9a-f-]{36}\/?$/i.test(u.pathname)) u.pathname = u.pathname.replace(/\/?$/, '/application');
    return u.href;
  }

  // A company careers link -> its public job board
  function boardFrom(link) {
    let u; try { u = new URL(/^https?:/.test(link) ? link : `https://${link}`); } catch { return null; }
    const org = decodeURIComponent(u.pathname.split('/').filter(Boolean)[0] || '');
    const gh = u.searchParams.get('for') || (org === 'embed' ? '' : org);
    if (/^(?:job-)?boards\.(?:eu\.)?greenhouse\.io$/.test(u.hostname) && gh) return { ats: 'greenhouse', org: gh };
    if (/^jobs\.(eu\.)?lever\.co$/.test(u.hostname) && org) return { ats: 'lever', org, eu: u.hostname.includes('.eu.') };
    if (u.hostname === 'jobs.ashbyhq.com' && org) return { ats: 'ashby', org };
    const wd = u.hostname.match(/^([\w-]+)\.(?:wd\d+\.)?myworkdayjobs\.com$/), seg = u.pathname.split('/').filter((x) => x && !/^[a-z]{2}-[a-z]{2}$/i.test(x));
    if (wd && seg[0]) return { ats: 'workday', org: wd[1], site: seg[0], home: `${u.origin}/${seg[0]}`, api: `${u.origin}/wday/cxs/${wd[1]}/${seg[0]}` };
    return null;
  }
  // "Posted 3 Days Ago" -> a time. Workday stops counting at 30.
  function daysAgo(text, now = Date.now()) {
    const n = /today/i.test(text) ? 0 : /yesterday/i.test(text) ? 1 : +((String(text).match(/(\d+)\+? days? ago/i) || [])[1] ?? NaN);
    return Number.isFinite(n) ? now - n * 864e5 : 0;
  }
  function fromWorkday(b, data, now) {
    return (data.jobPostings || []).filter((j) => j.externalPath && j.title).map((j) => {
      // Lists say "3 Locations"; the address still names the first one
      const first = decodeURIComponent((j.externalPath.match(/^\/job\/([^/]+)\//) || [])[1] || '').replace(/-+/g, ' ');
      const text = /^\d+ locations?$/i.test(j.locationsText || '') ? first : j.locationsText || first;
      return { title: j.title, company: b.name || b.org, url: b.home + j.externalPath, api: b.api + j.externalPath, locations: [text, /^remote$/i.test(j.remoteType || '') && 'Remote'].filter(Boolean), posted: daysAgo(j.postedOn, now) };
    });
  }
  // The full posting, for the systems whose lists leave it out
  function detail(j) {
    const w = j && j.jobPostingInfo;
    if (w) return { description: plain(w.jobDescription), ...(Date.parse(w.startDate) ? { posted: Date.parse(`${w.startDate}T12:00:00`) } : {}), locations: [w.location, ...(w.additionalLocations || []), /^remote$/i.test(w.remoteType || '') && 'Remote'].filter(Boolean) };
    return { description: plain(j.content), posted: Date.parse(j.first_published) || 0 };
  }
  const boardUrl = (b, light) => { const o = encodeURIComponent(b.org); return b.ats === 'greenhouse' ? `https://boards-api.greenhouse.io/v1/boards/${o}/jobs${light ? '' : '?content=true'}`
    : b.ats === 'lever' ? `https://api.${b.eu ? 'eu.' : ''}lever.co/v0/postings/${o}?mode=json` : `https://api.ashbyhq.com/posting-api/job-board/${o}`; };

  const decode = (s) => String(s || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
  // Greenhouse escapes its HTML, sometimes twice
  const plain = (html) => decode(decode(decode(html)).replace(/<(?:\/p|\/li|\/h\d|br)[^>]*>/gi, '\n').replace(/<[^>]*>/g, ' ')).replace(/[ \t]+/g, ' ').trim();
  function fromBoard(b, data) {
    if (b.ats === 'greenhouse') return (data.jobs || []).map((j) => ({ title: j.title, company: b.name || j.company_name || b.org, url: j.absolute_url, api: `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(b.org)}/jobs/${j.id}`, locations: [(j.location || {}).name].filter(Boolean), description: plain(j.content), posted: Date.parse(j.first_published) || 0 }));
    if (b.ats === 'lever') return (Array.isArray(data) ? data : []).map((j) => ({ title: j.text, company: b.name || b.org, url: j.hostedUrl, locations: (j.categories || {}).allLocations || [(j.categories || {}).location].filter(Boolean), description: leverText(j), created: j.createdAt || 0 }));
    return (data.jobs || []).filter((j) => j.isListed !== false).map((j) => ({ title: j.title, company: b.name || b.org, url: j.jobUrl, locations: [j.location, ...(j.secondaryLocations || []).map((l) => l.location), j.workplaceType === 'Remote' && 'Remote'].filter(Boolean), description: j.descriptionPlain || plain(j.descriptionHtml), posted: Date.parse(j.publishedAt) || 0 }));
  }
  const leverText = (j) => [j.descriptionPlain, ...(j.lists || []).map((l) => `${l.text}\n${plain(l.content)}`), j.additionalPlain].filter(Boolean).join('\n');

  // Plain starting letter that only repeats facts from the resume and the listing
  function letter(job, me) {
    const shared = (job.match && job.match.shared && job.match.shared.length ? job.match.shared : (me.strongest || [])).slice(0, 5);
    const list = shared.length > 1 ? `${shared.slice(0, -1).join(', ')} and ${shared[shared.length - 1]}` : shared[0];
    const grad = me.graduation ? new Date(`${me.graduation}-15T12:00:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : '';
    const future = me.graduation && new Date(`${me.graduation}-28T12:00:00`) > new Date();
    const study = me.major && me.school ? (future ? `I am completing a degree in ${me.major} at ${me.school}${grad ? ` and graduate in ${grad}` : ''}.` : `I studied ${me.major} at ${me.school}.`) : '';
    return [`Dear ${job.company} hiring team,`, [`I am applying for the ${job.title} role.`, study].filter(Boolean).join(' '),
      list ? `My coursework, projects and work experience include ${list}. My resume has the details.` : 'My resume has the details of my experience.',
      'I would welcome the chance to talk about the role. Thank you for your time.', [me.firstName, me.lastName].filter(Boolean).join(' ')].join('\n\n');
  }

  root.JobMatch = { inUS, yearsAsked, SKILLS, FIELDS, skillsIn, fieldStrength, readResume, readJobs, readEducation, gpaAsked, score, rank, key, applyUrl, boardFrom, boardUrl, fromBoard, fromWorkday, detail, daysAgo, leverText, plain, letter };
})(typeof globalThis !== 'undefined' ? globalThis : this);
