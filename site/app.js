import {DONATIONS_OPEN, createApi, escapeHTML as h, safeColor, activeRound, calendarIdentity, LUDUS_URL, SESSION_KEY} from "./core.mjs?v=17";
const app = document.querySelector("#app");
const weekdays = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
let viewId = 0;
const {request, list, getSession, saveSession, clearSession} = createApi({storage: localStorage,
  onExpired: () => { location.hash = "#/login"; }});
const current = id => id === viewId;
function busy(button, value) {
  button.disabled = value;
  button.setAttribute("aria-busy", String(value));
}
function errorHTML(error) { return `<p class="error" role="alert">${h(error.message)}</p><button class="pill" data-retry>Refresh this page</button>`; }
function paymentMessage(day, person) {
  const note = h("February 2027 | " + person.name + " | Day " + day + " | Round " + person.round);
  if (!DONATIONS_OPEN) return `<div class="notice">February ${day} is reserved for ${h(person.name)}. No payment has been taken. Save this note for when Ludus opens.<p>${note}</p><button class="pill" data-note="${note}">Copy payment note</button></div>`;
  return `<div class="notice">Day ${day} is reserved. Donate $${day} to the calendar fundraiser. Credit ${h(person.name)} in Student Credit. Paste this in Comments so we can credit your student.<p>${note}</p><button class="pill" data-note="${note}">Copy payment note</button><a href="${LUDUS_URL}" target="_blank" rel="noopener noreferrer">Open Ludus in a new tab →</a></div>`;
}

function groupDays(days) {
  const map = new Map();
  for (const d of days) {
    if (!map.has(d.participant_id)) map.set(d.participant_id, []);
    map.get(d.participant_id).push(d);
  }
  return map;
}
function sharing(person) {
  const url = new URL('./', location.href);
  url.hash = '/calendar/' + encodeURIComponent(person.slug);
  const subject = 'Support ' + person.name + ' at Catawba Ridge Theatre';
  const message = 'Help ' + person.name + ' raise money for Catawba Ridge Theatre! Pick a February date and give that amount. February 12 means $12.' + '\n\n' + url.href;
  const email = 'mailto:?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(message.replaceAll('\n','\r\n'));
  return `<div class="sharebar">
    <button class="pill" type="button" data-share data-text="${h(message)}">Share calendar</button>
    <a class="pill" href="${h(email)}">Email calendar</a>
    <button class="pill" type="button" id="share-calendar" data-copy="${h(url.href)}">Copy link</button>
    <button class="pill" type="button" data-print>Print calendar</button>
    <span role="status"></span>
  </div>
  <div class="print-intro"><strong>Catawba Ridge Theatre · February 2027</strong>
    <h2>Support ${h(person.name)}</h2>
    <p>Choose an open date and give that dollar amount. Each full calendar raises $406 for student headshots and backstage curtains.</p>
    <p>Reserve a date online and credit ${h(person.name)} when you pay.</p>
    <a href="${h(url.href)}">${h(url.href)}</a>
  </div>`;
}
app.addEventListener('click', async e => {
  const note = e.target.closest('[data-note]');
  if (note) {
    try {await navigator.clipboard.writeText(note.dataset.note);note.textContent='Copied!';}
    catch {note.textContent='Select the note above to copy it';}
    return;
  }
  if (e.target.closest('[data-print]')) return window.print();
  const button = e.target.closest('[data-share],[data-copy]');
  if (!button) return;
  const msg = button.parentElement.querySelector('[role=status]');
  const text = button.dataset.copy || button.dataset.text;
  msg.textContent = '';
  if (button.hasAttribute('data-share') && navigator.share) {
    // Some receivers drop the separate Web Share URL. Keep it in the actual message.
    try { await navigator.share({text}); return; }
    catch (err) { if (err.name === 'AbortError') return; }
  }
  try {
    await navigator.clipboard.writeText(text);
    msg.textContent = button.dataset.copy ? 'Calendar link copied!' : 'Message and calendar link copied!';
  } catch {
    const field = document.createElement('textarea');
    field.readOnly = true;
    field.value = text;
    field.setAttribute('aria-label','Calendar link and message');
    msg.textContent = 'Select and copy the text below.';
    msg.append(field);
    field.focus();
    field.select();
  }
});
async function loadPeople() {
  const [people, days] = await Promise.all([
    list("rest/v1/participants?select=id,slug,name,initials,color,raised,goal&active=eq.true&order=display_order,id"),
    list("rest/v1/sponsored_days?select=participant_id,day,amount,round&order=id"),
  ]);
  const grouped = groupDays(days);
  return people.map(person => activeRound(person, grouped.get(person.id) || []));
}

function header() {
  return `<header class="topbar">
    <a class="brand" href="#/"><span class="mark">CR</span><span>Catawba Ridge Theatre</span></a>
    <nav><a href="#/">All calendars</a>${getSession() ? '<a class="pill create-link" href="#/dashboard">My dashboard</a>' : '<a class="pill signin" href="#/login">Sign in</a><a class="pill create-link" href="#/create">Create a calendar</a>'}</nav>
  </header>`;
}

function footer() {
  return `<footer><b>Catawba Ridge Theatre</b><em>Small days. Big difference.</em><span>February Calendar Fundraiser · 2027</span></footer>`;
}

function calendarGrid(person, readOnly = false) {
  const blanks = "<span></span>".repeat(1);
  const days = Array.from({ length: 28 }, (_, index) => {
    const day = index + 1;
    const paid = person.sponsored.includes(day);
    return `<button type="button" data-day="${day}" aria-label="February ${day}, ${paid ? 'reserved' : `$${day} donation`}" class="${paid ? "sponsored" : ""}" ${readOnly || paid || person.full ? "disabled" : ""}>
      <b>${day}</b><small>${paid ? "♥ Taken" : `$${day}`}</small>
    </button>`;
  }).join("");
  return `<div class="calendar ${person.round > 1 ? "encore" : ""}">
    <div class="month"><span>${person.round > 1 ? `ENCORE ROUND ${person.round}` : ""}</span><h2>February <em>2027</em></h2><span></span></div>
    <div class="weekdays">${weekdays.map((day) => `<span>${day}</span>`).join("")}</div>
    <div class="days">${blanks}${days}</div>
  </div>`;
}

async function home() {
  const id = viewId;
  app.innerHTML = `${header()}<main><section class="hero">
    <div><p class="eyebrow">FEBRUARY 2027 &nbsp; / &nbsp; CATAWBA RIDGE THEATRE</p><h1>Pick a day.<br><em>Back the show.</em></h1>
    <p class="lead">Choose a student and a date. February 12 means a $12 gift. Fill all 28 days and one calendar brings in $406 for our theatre.</p>
    ${DONATIONS_OPEN?'':'<p class="muted"><strong>Reservations are open.</strong> Payment through Ludus will open separately.</p>'}
    <div class="hero-actions"><a class="button" href="#fundraisers">Find a student →</a><a href="#how">How it works</a></div></div>
    <div class="stage">${[1,2,3,4].map(i=>`<img src="./show${i}.jpg" alt="${['Three actors in matching blue dresses','Mamma Mia! ensemble on a blue-lit stage','Alice and the Queen of Hearts','Two actors dancing under stage lights'][i-1]}">`).join('')}</div>
  </section>
  <section class="impact-strip"><div><strong id="raised-together">—</strong><span>reserved together</span></div><div><strong id="active-calendars">—</strong><span>active calendars</span></div><div><strong id="ways-to-help">—</strong><span>open dates</span></div></section>
  <section id="fundraisers" class="fundraisers"><p class="eyebrow">OUR FUNDRAISERS</p><h2>Who will you support?</h2><input class="finder" disabled type="search" aria-label="Find a student" placeholder="Search by name"><p role="status" id="matches"></p><div class="cards" id="cards"><p>Loading calendars…</p></div></section>
  <section class="gear"><p class="eyebrow">WHERE YOUR GIFT GOES</p><h2>Behind the curtain</h2><div>
  <article><img src="./drape.jpg" loading="lazy" alt="Pipe and drape backdrop kit"><h3>50′ × 8′ pipe and drape</h3><p>Portable curtains give our crew a way to hide scenery and create backstage space wherever we perform.</p><a href="https://www.onlineeei.com/50x8_backdrop_kit.cfm">See the backdrop kit ↗</a></article>
  <article><img src="./camera.jpg" loading="lazy" alt="Example camera for student headshots"><h3>A camera for student headshots</h3><p>A dedicated camera will let us take student headshots for playbills, cast announcements and theatre portfolios. Camera shown as an example.</p></article></div></section>
  <section id="how" class="how-section"><p class="eyebrow">HOW IT WORKS</p><h2>Pick a day.<br><em>Support our stage.</em></h2><div class="how-steps"><article><b>01</b><h3>Choose a fundraiser</h3><p>Select the participant you want to support.</p></article><article><b>02</b><h3>Pick a February date</h3><p>The date number is the donation amount. Open dates are ready to choose.</p></article><article><b>03</b><h3>Complete payment</h3><p>${DONATIONS_OPEN?'Complete your donation on Ludus.':'Save your payment note and pay when the Ludus fundraiser opens.'}</p></article></div><a class="button" href="#/create">Create a calendar →</a></section>
  </main>${footer()}`;
  try {
    const people = await loadPeople();
    if (!current(id)) return;
    document.querySelector('.finder').oninput = e => {
      let count=0;
      for(const card of document.querySelectorAll('#cards .person')) {
        card.hidden=!card.querySelector('b').textContent.toLowerCase().includes(e.target.value.trim().toLowerCase());
        if(!card.hidden) count++;
      }
      document.querySelector('#matches').textContent=count?'':'No matching students.';
    };
    document.querySelector('.finder').disabled=false;
    const totalRaised = people.reduce((sum, person) => sum + Number(person.raised || 0), 0);
    const availableDates = people.reduce((sum, person) => sum + (28 - person.sponsored.length), 0);
    document.querySelector("#raised-together").textContent = `$${totalRaised.toLocaleString()}`;
    document.querySelector("#active-calendars").textContent = people.length;
    document.querySelector("#ways-to-help").textContent = availableDates;
    document.querySelector("#cards").innerHTML = people.map((person) => {
      const percent = Math.min(100, Math.round(person.raised / person.goal * 100));
      return `<a class="person" href="#/calendar/${encodeURIComponent(person.slug)}">
        <span class="avatar" style="background:${safeColor(person.color)}">${h(person.initials)}</span>
        <span class="details"><b>${h(person.name)}</b><i><span style="width:${percent}%"></span></i><small>$${person.raised} of $${person.goal} reserved</small></span><strong>↗</strong>
      </a>`;
    }).join("") || '<p>No calendars yet. Create yours to get started!</p>';
    document.querySelector('.impact-strip > div > span').textContent = 'reserved together';
    if (location.hash === '#how' || location.hash === '#fundraisers') document.getElementById(location.hash.slice(1))?.scrollIntoView();
  } catch (error) {
    if (current(id)) document.querySelector("#cards").innerHTML = errorHTML(error);
  }
}

async function personalCalendar(slug, notice = "") {
  const id = viewId;
  app.innerHTML = `${header()}<main class="personal"><p>Loading calendar…</p></main>${footer()}`;
  try {
    if (!/^[a-z0-9-]{1,120}$/.test(slug)) throw new Error('Invalid calendar link.');
    const [person] = await list('rest/v1/participants?select=id,slug,name,initials,color,raised,goal&active=eq.true&slug=eq.'+slug);
    if (!current(id)) return;
    if (person && person.slug === slug) {
      const dates = await list('rest/v1/sponsored_days?select=day,amount,round&participant_id=eq.'+person.id+'&order=id');
      if(!current(id)) return;
      Object.assign(person,activeRound(person,dates));
    } else throw new Error('That calendar could not be found.');
    if (!person.name?.trim() || !person.id) throw new Error("This student calendar is unavailable.");
    app.innerHTML = `${header()}<main class="personal">
      <section><a href="#/">← All fundraisers</a><p class="eyebrow">FEBRUARY CALENDAR FUNDRAISER</p><h1>Support<br><em>${h(person.name)}</em></h1>
      <p class="lead">${DONATIONS_OPEN ? 'Pick a date and confirm your student. On Ludus, credit the same student and paste your payment note into Comments.' : 'Choose a date and confirm your student to reserve it. Save your payment note. Ludus payments are not open yet.'}</p>
      <p class="total"><b>$${person.raised}</b> reserved of $${person.goal}</p><p class="muted">Reservations include payments awaiting admin review.</p>${sharing(person)}</section>
      <section>${calendarGrid(person)}<dialog id="credit"><form method="dialog"><p class="eyebrow">CONFIRM STUDENT CREDIT</p><h2></h2><p id="credit-amount"></p><p>Use this student’s name in Ludus Student Credit. Copy the note below into the required Comments field.</p><p id="reference"></p><button class="pill" type="button" data-note="">Copy payment note</button><div class="sharebar"><button type="submit" value="cancel" class="pill">Cancel</button><button class="button" type="submit" value="reserve">Confirm student and reserve</button></div></form></dialog><div id="payment-note" role="status" aria-live="polite">${notice}</div></section>
    </main>${footer()}`;

    if (notice) document.querySelector('#payment-note').scrollIntoView({block:'center'});
    let saving = false;
    const dialog = document.querySelector('#credit');
    let selected;
    document.querySelectorAll(".days button:not(:disabled)").forEach(button => {
      button.addEventListener("click", () => {
        if(saving || !current(id)) return;
        selected = button;
        const day = Number(button.dataset.day);
        dialog.querySelector('h2').textContent = person.name;
        dialog.querySelector('#credit-amount').textContent = 'February '+day+' · $'+day+' · Round '+person.round;
        const copy = dialog.querySelector('[data-note]');
        copy.textContent = 'Copy payment note';
        copy.dataset.note = dialog.querySelector('#reference').textContent = 'February 2027 | '+person.name+' | Day '+day+' | Round '+person.round;
        dialog.showModal();
      });
    });
    dialog.querySelector('form').addEventListener('submit', async event => {
        event.preventDefault();
        dialog.close();
        if(event.submitter?.value!=='reserve'||!selected||saving||!current(id)) return;
        const button = selected;
        saving = true;
        const day = Number(button.dataset.day);
        const paymentTab = DONATIONS_OPEN ? window.open("about:blank", "_blank") : null;
        if (paymentTab) paymentTab.opener = null;
        busy(button, true);
        document.querySelectorAll('.days button').forEach(b => b.disabled = true);
        document.querySelector("#payment-note").innerHTML = `<div class="notice">Reserving day ${day}…</div>`;
        try {
          await request("rest/v1/sponsored_days", {
            method: "POST",
            body: JSON.stringify({ participant_id: person.id, day, amount: day, paid: false, round: person.round }),
          });
          if (paymentTab) {
            paymentTab.location.href = LUDUS_URL;
          }
          if (current(id)) await personalCalendar(slug, paymentMessage(day,person));
        } catch (error) {
          if (paymentTab) paymentTab.close();
          if (current(id)) {
            busy(button, false);
            document.querySelector("#payment-note").innerHTML = errorHTML(error);
          }
        }
      });
  } catch (error) {
    if (current(id)) document.querySelector(".personal").innerHTML = notice + errorHTML(error);
  }
}

function login(creating = false) {
  const id = viewId;
  if (getSession()) return dashboard();
  app.innerHTML = `<main class="auth"><a class="brand" href="#/"><span class="mark">CR</span><span>Catawba Ridge Theatre</span></a>
    <section class="auth-card"><p class="eyebrow" id="auth-label">CALENDAR OWNERS</p><h1 id="auth-title">Welcome<br><em>back.</em></h1>
    <p id="auth-copy">Sign in with the email and password connected to your fundraiser.</p>
    <form id="auth-form"><label>Email<input id="email" type="email" autocomplete="email" maxlength="254" required></label><label>Password<input id="password" type="password" autocomplete="current-password" required></label>
    <label class="reveal"><input type="checkbox" id="show-pass">Show password</label>
    <p id="auth-message" role="status" aria-live="polite"></p><button class="button" type="submit">Sign in securely</button></form>
    <button class="link-button" id="switch-auth">New participant? Create an account</button><a href="#/">← Return to all calendars</a></section></main>`;

  let submitting = false;
  const switchButton = document.querySelector("#switch-auth");
  switchButton.addEventListener("click", () => {location.hash = creating ? '#/login' : '#/create';});
  document.querySelector('#show-pass').onchange = e => {
    document.querySelector('#password').type = e.target.checked ? 'text' : 'password';
  };
  {
    document.querySelector('#password').autocomplete = creating ? 'new-password' : 'current-password';
    document.querySelector('#password').minLength = creating ? 8 : 1;
    document.querySelector("#auth-label").textContent = creating ? "JOIN THE FUNDRAISER" : "CALENDAR OWNERS";
    document.querySelector("#auth-title").innerHTML = creating ? "Create your<br><em>account.</em>" : "Welcome<br><em>back.</em>";
    document.querySelector("#auth-copy").textContent = creating ? "Use at least 8 characters for your password. After signing up, choose the name supporters will see on your February calendar." : "Sign in with the email and password connected to your fundraiser.";
    document.querySelector("#auth-form .button").textContent = creating ? "Create my account" : "Sign in securely";
    switchButton.textContent = creating ? "Already have an account? Sign in" : "New participant? Create an account";
    document.querySelector("#auth-message").textContent = "";
  }
  document.querySelector("#auth-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (submitting) return;
    submitting = true;
    const submit = event.currentTarget.querySelector('button[type="submit"]');
    busy(submit, true);
    switchButton.disabled = true;
    const message = document.querySelector("#auth-message");
    message.textContent = "Please wait…";
    try {
      const email = document.querySelector("#email").value.trim();
      const password = document.querySelector("#password").value;
      const data = await request(creating ? "auth/v1/signup" : "auth/v1/token?grant_type=password", {
        method: "POST", body: JSON.stringify({ email, password }),
      });
      if (!current(id)) return;
      if (data.access_token) {
        saveSession(data);
        document.querySelector('#password').value = '';
        location.hash = "#/dashboard";
      } else {
        message.className = "success";
        message.textContent = "Account created! Check your email to confirm it, then return here to sign in.";
      }
    } catch (error) {
      if (current(id)) { message.className = "error"; message.textContent = error.message; }
    } finally {
      submitting = false;
      busy(submit, false);
      switchButton.disabled = false;
    }
  });
}

async function dashboard() {
  const id = viewId;
  const session = getSession();
  if (!session) return login();
  app.innerHTML = `${header()}<main class="dashboard"><div class="dash-head"><div><p class="eyebrow">STUDENT DASHBOARD</p><h1>Your February<br><em>calendar.</em></h1></div><div class="account-actions" id="account-actions"><button class="pill" id="signout">Sign out</button></div></div><div id="dashboard-content"><p>Loading…</p></div></main>`;
  document.querySelector("#signout").addEventListener("click", async () => {
    busy(document.querySelector('#signout'), true);
    await request("auth/v1/logout", { method: "POST" }, true).catch(() => {});
    clearSession();
    location.hash = "#/";
  });
  try {
    const adminRows = await request(`rest/v1/calendar_admins?select=user_id&user_id=eq.${session.user.id}`, {}, true);
    if (!current(id)) return;
    if (adminRows.length) {
      document.querySelector("#account-actions").insertAdjacentHTML("afterbegin", `<a class="button" href="#/admin">Admin controls</a>`);
    }
    const calendars = await request(`rest/v1/participants?select=id,slug,name,initials,raised,goal&owner_id=eq.${session.user.id}`, {}, true);
    if (!current(id)) return;
    if (!calendars[0]) {
      document.querySelector("#dashboard-content").innerHTML = `<section class="setup"><h2>Create your calendar</h2><form id="name-form"><label>Public display name (first name and last initial work well)<input id="name" autocomplete="name" maxlength="80" required></label><p id="setup-message" role="status"></p><button type="submit" class="button">Create my calendar</button></form></section>`;
      let creatingCalendar = false;
      document.querySelector("#name-form").addEventListener("submit", async (event) => {
        event.preventDefault();
        if (creatingCalendar) return;
        creatingCalendar = true;
        const submit = event.currentTarget.querySelector('button[type="submit"]');
        busy(submit, true);
        try {
          const {name, initials, slug} = calendarIdentity(document.querySelector('#name').value, session.user.id);
          await request("rest/v1/participants", { method: "POST", body: JSON.stringify({ owner_id: session.user.id, name, slug, initials, color: "#123d2c", goal: 406, raised: 0 }) }, true);
          if (current(id)) await dashboard();
        } catch (error) {
          if (current(id)) document.querySelector("#setup-message").textContent = error.message;
        } finally {
          creatingCalendar = false;
          busy(submit, false);
        }
      });
      return;
    }
    const person = calendars[0];
    const reservedDays = await list(`rest/v1/sponsored_days?select=day,amount,round&participant_id=eq.${person.id}&order=id`, true);
    if (!current(id)) return;
    Object.assign(person, activeRound(person, reservedDays));
    document.querySelector("#dashboard-content").innerHTML = `<div class="dashboard-actions"><a class="button" href="#/calendar/${encodeURIComponent(person.slug)}">View public calendar →</a></div><p class="total"><b>$${person.raised}</b> reserved of $${person.goal}</p><p>Round ${person.round} · ${person.sponsored.length} of 28 dates reserved · $${person.goal-person.raised} left to reserve.</p><progress max="${person.goal}" value="${person.raised}" aria-label="Reserved funds"></progress>${sharing(person)}<p> Administrators review Ludus payments and reopen unpaid dates.</p>${calendarGrid(person, true)}<p id="dash-message" role="status"></p>`;

  } catch (error) {
    if (current(id)) document.querySelector("#dashboard-content").innerHTML = errorHTML(error);
  }
}

async function admin() {
  const id = viewId;
  const session = getSession();
  if (!session) {
    location.hash = "#/login";
    return;
  }
  app.innerHTML = `${header()}<main class="dashboard admin"><div class="dash-head"><div><p class="eyebrow">ADMINISTRATOR</p><h1>All calendar<br><em>controls.</em></h1></div><a class="pill" href="#/dashboard">My dashboard</a></div><p class="lead">Use these controls to reopen a date when its payment was not completed.</p><div id="admin-content"><p>Loading calendars…</p></div></main>`;
  try {
    const adminRows = await request(`rest/v1/calendar_admins?select=user_id&user_id=eq.${session.user.id}`, {}, true);
    if (!current(id)) return;
    if (!adminRows.length) throw new Error("This account does not have administrator access.");
    const [people, paidDays] = await Promise.all([
      list("rest/v1/participants?select=id,name,slug&active=eq.true&order=display_order,id"),
      list("rest/v1/sponsored_days?select=participant_id,day,round,paid&order=participant_id,round,day", true),
    ]);
    if (!current(id)) return;
    const grouped = groupDays(paidDays);
    const sum = rows => rows.reduce((n,d)=>n+Number(d.day),0);
    const pending = paidDays.filter(d=>!d.paid);
    document.querySelector("#admin-content").innerHTML = people.map((person) => {
      const days = grouped.get(person.id) || [];
      return `<section class="admin-person"><div><h2>${h(person.name)}</h2><p>$${sum(days.filter(d=>d.paid))} confirmed · $${sum(days.filter(d=>!d.paid))} pending</p><a href="#/calendar/${encodeURIComponent(person.slug)}">View public calendar →</a><button class="delete-calendar" data-person="${h(person.id)}" data-name="${h(person.name)}">Delete calendar</button></div><div class="admin-days">${days.length ? days.map((item) => `<div class="reservation"><span>Round ${Number(item.round)} · Day ${Number(item.day)} · ${item.paid ? 'Payment confirmed' : 'Awaiting payment review'}</span>${item.paid ? '' : `<button class="confirm-payment pill" data-person="${h(person.id)}" data-day="${Number(item.day)}" data-round="${Number(item.round)}">Mark paid</button>`}<button class="admin-day" data-person="${h(person.id)}" data-day="${Number(item.day)}" data-round="${Number(item.round)}">Reopen day ${Number(item.day)}</button></div>`).join("") : "<span>No reserved dates</span>"}</div></section>`;
    }).join("") || '<p>No active calendars to manage.</p>';
    document.querySelector("#admin-content").insertAdjacentHTML('afterbegin',`<div class="summary"><strong>$${sum(paidDays)-sum(pending)} confirmed</strong> · $${sum(pending)} pending · ${people.length} calendars</div><label><input type="checkbox" id="pending"> Only show reservations awaiting review (${pending.length})</label>`);
    document.querySelector('.summary').insertAdjacentHTML('beforeend','<button class="pill" id="report">Download CSV</button>');
    document.querySelector('#report').onclick=()=>{
      const rows=[['Student','Round','Day','Amount USD','Status']];
      for (const person of people) {
        for (const d of grouped.get(person.id)||[]) rows.push([person.name,d.round,d.day,d.day,d.paid?'Confirmed':'Pending']);
      }
      const cell=value=>'"'+String(value).replace(/^\s*[=+@-]/,"'$&").replaceAll('"','""')+'"';
      const url=URL.createObjectURL(new Blob([rows.map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
      const link=document.createElement('a');link.href=url;link.download='February-2027-reservations.csv';link.click();
      setTimeout(()=>URL.revokeObjectURL(url),3000);
    };
    document.querySelector('#pending').onchange=e=>{
      for(const row of document.querySelectorAll('.reservation')) row.hidden=e.target.checked&&!row.querySelector('.confirm-payment');
      for(const card of document.querySelectorAll('.admin-person')) card.hidden=e.target.checked&&!card.querySelector('.confirm-payment');
    };
    let changing = false;
    document.querySelectorAll('.confirm-payment').forEach(button => button.addEventListener('click', async () => {
      if (changing || !current(id)) return;
      if (!window.confirm(`Have you verified the $${button.dataset.day} payment in Ludus for this calendar?`)) return;
      changing = true;
      busy(button, true);
      try {
        const rows = await request(`rest/v1/sponsored_days?select=id&participant_id=eq.${button.dataset.person}&day=eq.${button.dataset.day}&round=eq.${button.dataset.round}`, {method:'PATCH', headers:{Prefer:'return=representation'}, body:JSON.stringify({paid:true})}, true);
        if (!rows?.length) throw new Error('That reservation changed or your admin access expired. Refresh to check.');
        if (current(id)) await admin();
      } catch (error) { if (current(id)) window.alert(error.message); }
      finally { changing = false; busy(button, false); }
    }));
    document.querySelectorAll(".admin-day").forEach((button) => button.addEventListener("click", async () => {
      if (changing || !current(id)) return;
      const day = Number(button.dataset.day);
      if (!window.confirm(`Reopen day ${day}? It will become available on the public calendar.`)) return;
      changing = true;
      busy(button, true);
      try {
        const rows = await request(`rest/v1/sponsored_days?select=id&participant_id=eq.${button.dataset.person}&day=eq.${day}&round=eq.${button.dataset.round}`, { method: "DELETE", headers:{Prefer:'return=representation'} }, true);
        if (!rows?.length) throw new Error('That reservation changed or your admin access expired. Refresh to check.');
        if (current(id)) await admin();
      } catch (error) {
        if (current(id)) window.alert(error.message);
      } finally { changing = false; busy(button, false); }
    }));
    document.querySelectorAll(".delete-calendar").forEach((button) => button.addEventListener("click", async () => {
      if (changing || !current(id)) return;
      if (!window.confirm(`Permanently delete ${button.dataset.name}'s calendar and all of its reserved dates?`)) return;
      changing = true;
      busy(button, true);
      try {
        const rows = await request(`rest/v1/participants?select=id&id=eq.${button.dataset.person}`, { method: "DELETE", headers:{Prefer:'return=representation'} }, true);
        if (!rows?.length) throw new Error('That calendar changed or your admin access expired. Refresh to check.');
        if (current(id)) await admin();
      } catch (error) {
        if (current(id)) window.alert(error.message);
      } finally { changing = false; busy(button, false); }
    }));
  } catch (error) {
    if (current(id)) document.querySelector("#admin-content").innerHTML = errorHTML(error);
  }
}

function route() {
  viewId++;
  window.scrollTo(0,0);
  const path = location.hash.replace(/^#/, "") || "/";
  if (path.startsWith("/calendar/")) {
    let slug;
    try { slug = decodeURIComponent(path.split('/')[2]); } catch { slug = ''; }
    return personalCalendar(slug);
  }
  if (path === "/create") return login(true);
  if (path === "/login") return login();
  if (path === "/dashboard") return dashboard();
  if (path === "/admin") return admin();
  return home();
}

window.addEventListener("hashchange", route);
window.addEventListener('storage', event => { if (event.key === SESSION_KEY && !event.newValue) route(); });
app.addEventListener('click', event => { if (event.target.closest('[data-retry]')) route(); });
route();
