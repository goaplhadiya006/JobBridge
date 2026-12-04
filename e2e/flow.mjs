import chromium from "@sparticuz/chromium"; import puppeteer from "puppeteer-core";
const BASE="http://127.0.0.1:5173", API="http://127.0.0.1:5000/api";
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const browser=await puppeteer.launch({args:[...chromium.args,"--no-sandbox"],executablePath:await chromium.executablePath(),headless:"shell",defaultViewport:{width:1280,height:900}});
const p=await browser.newPage(); const issues=[]; let step="";
p.on("response",r=>{ if(r.status()>=400&&r.url().includes(":5000")) issues.push(`[${step}] HTTP ${r.status()} ${r.request().method()} ${r.url().replace("http://127.0.0.1:5000","")}`); });
p.on("pageerror",e=>issues.push(`[${step}] pageerror ${e}`));
const text=()=>p.evaluate(()=>document.body.innerText);
const ok=(c,m)=>console.log(c?"PASS":"FAIL","-",m);
async function clickText(sel,re){ const h=await p.evaluateHandle((sel,src)=>[...document.querySelectorAll(sel)].find(e=>new RegExp(src,"i").test(e.innerText||e.getAttribute("aria-label")||"")),sel,re); const el=h.asElement(); if(!el) return false; await el.click(); return true; }
async function reset(){ await p.goto(BASE+"/",{waitUntil:"domcontentloaded"}); await p.evaluate(()=>{localStorage.clear();sessionStorage.clear();}); }
async function uiLogin(email){ await reset(); await p.goto(BASE+"/login",{waitUntil:"networkidle0"}); await p.type("#email",email); await p.type("#password","Demo@123"); await Promise.all([p.waitForNavigation({waitUntil:"networkidle0"}).catch(()=>{}),p.click("form button.btn-primary")]); await sleep(800); }
const email=`e2e${Date.now()}@example.com`;

step="register"; await reset(); await p.goto(BASE+"/register",{waitUntil:"networkidle0"});
console.log("register fields:", await p.$$eval("input,select",e=>e.map(x=>x.id||x.name).join(",")));
await p.type("#name","Asha Patel"); await p.type("#email",email); await p.type("#password","Demo@123");
const c=await p.$("#confirmPassword"); if(c) await c.type("Demo@123");
await Promise.all([p.waitForNavigation({waitUntil:"networkidle0"}).catch(()=>{}),p.click("form button.btn-primary")]); await sleep(1000);
ok(/dashboard/.test(p.url()),"register -> lands on dashboard ("+p.url()+")");

step="resume upload"; await p.goto(BASE+"/dashboard/resume",{waitUntil:"networkidle0"});
const f=await p.$("#resume-file"); await sleep(2000); await f.uploadFile(process.env.RESUME||"resume.pdf"); await sleep(7000);
let t=await text(); ok(/resume\.pdf/i.test(t),"resume appears in list");
step="analyze"; ok(await clickText("button","analy[sz]e"),"clicked Analyze"); await sleep(15000); t=await text();
console.log("--- analysis text ---\n"+t.slice(0,1400));
ok(/\b\d{1,3}\s*\/\s*100\b/.test(t),"resume score shown"); ok(/python/i.test(t),"extracted Python skill");

step="assistant"; await p.goto(BASE+"/dashboard",{waitUntil:"networkidle0"}); await sleep(4000); t=await text(); console.log("--- dashboard ---\n"+t.slice(0,900));
ok(/Python Developer|Data|Backend|Web|Software/i.test(t),"career assistant shows a predicted category");

// recruiter1's job id via API
const lg=await (await fetch(API+"/auth/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:"recruiter1@jobbridge.demo",password:"Demo@123"})})).json();
const mine=await (await fetch(API+"/jobs/mine",{headers:{authorization:"Bearer "+lg.token}})).json();
const job=mine.jobs.find(j=>j.status==="published"&&j.type!=="internship")||mine.jobs[0]; console.log("target job:",job.title);

step="job match"; await p.goto(BASE+"/jobs/"+job._id,{waitUntil:"networkidle0"}); await sleep(5000); t=await text(); console.log("--- job detail ---\n"+t.slice(0,1500));
ok(/match/i.test(t),"match panel visible"); ok(/%/.test(t),"match percentage shown");
step="apply"; await p.type("#cover","I am keen on this role and have relevant Python and MongoDB experience."); ok(await clickText("button","apply now"),"clicked Apply"); await sleep(5000); t=await text(); ok(/applied|submitted|already/i.test(t),"application confirmed");
step="applications"; await p.goto(BASE+"/dashboard/applications",{waitUntil:"networkidle0"}); await sleep(1500); t=await text(); ok(t.includes(job.title),"application listed in seeker dashboard"); console.log(t.slice(0,500));

step="recruiter"; await uiLogin("recruiter1@jobbridge.demo"); await p.goto(BASE+"/recruiter/applications",{waitUntil:"networkidle0"}); await sleep(2000); t=await text();
ok(t.includes("Asha Patel"),"recruiter sees the new applicant"); console.log(t.slice(0,700));
const link=await p.evaluateHandle(()=>[...document.querySelectorAll("a")].find(a=>/Asha Patel/.test(a.innerText)||(a.closest("tr,li,div")?.innerText||"").includes("Asha Patel")&&/applications\//.test(a.getAttribute("href")||"")));
if(link.asElement()){ await Promise.all([p.waitForNavigation({waitUntil:"networkidle0"}).catch(()=>{}),link.asElement().click()]); await sleep(3000); t=await text(); console.log("--- application detail ---\n"+t.slice(0,1200)); ok(/%|match/i.test(t),"recruiter sees match info");
 step="shortlist"; ok(await clickText("button","^\\s*shortlist"),"clicked Shortlist"); await sleep(2500); t=await text(); ok(/shortlisted/i.test(t),"status shows Shortlisted"); } else ok(false,"could not open application detail");

step="notify"; await uiLogin(email); await p.goto(BASE+"/notifications",{waitUntil:"networkidle0"}); await sleep(1500); t=await text(); console.log("--- notifications ---\n"+t.slice(0,600)); ok(/shortlist/i.test(t),"seeker notified of shortlist");
console.log("\nISSUES:"); [...new Set(issues)].forEach(i=>console.log(i)); await browser.close();
