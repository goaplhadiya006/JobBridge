import chromium from "@sparticuz/chromium"; import puppeteer from "puppeteer-core";
const BASE="http://127.0.0.1:5173";
const browser = await puppeteer.launch({ args:[...chromium.args,"--no-sandbox"], executablePath: await chromium.executablePath(), headless:"shell", defaultViewport:{width:1280,height:900} });
const issues=[]; let current="";
let SHARED=null; async function newCtx(){ if(SHARED){ await SHARED.goto(BASE+"/",{waitUntil:"domcontentloaded"}); await SHARED.evaluate(()=>{localStorage.clear();sessionStorage.clear();}); await SHARED.deleteCookie(...(await SHARED.cookies())); return SHARED; } const p=await browser.newPage(); SHARED=p;
  p.on("response",r=>{ if(r.status()>=400 && r.url().includes(":5000")) issues.push(`[${current}] HTTP ${r.status()} ${r.request().method()} ${r.url().replace("http://127.0.0.1:5000","")}`); });
  p.on("console",m=>{ if(m.type()==="error" && !/Failed to load resource/.test(m.text())) issues.push(`[${current}] console: ${m.text().slice(0,160)}`); });
  p.on("pageerror",e=>issues.push(`[${current}] pageerror: ${String(e).slice(0,160)}`)); return p; }
async function login(p,email){ current="login "+email; await p.goto(BASE+"/login",{waitUntil:"networkidle0"}); await p.type("#email",email); await p.type("#password","Demo@123"); await Promise.all([p.waitForNavigation({waitUntil:"networkidle0"}).catch(()=>{}),p.click("form button.btn-primary")]); await new Promise(r=>setTimeout(r,800)); return p.url(); }
async function visit(p,path){ current=path; await p.goto(BASE+path,{waitUntil:"networkidle0"}); await new Promise(r=>setTimeout(r,600)); const t=await p.evaluate(()=>document.body.innerText); const bad=/something went wrong|unexpected error|\bundefined\b|\bNaN\b|\[object Object\]/.exec(t); console.log(path.padEnd(34), String(t.length).padStart(5),"chars", bad?("  !! "+bad[0]):""); return t; }
const roles={ seeker:["seeker1@jobbridge.demo",["/dashboard","/dashboard/profile","/dashboard/resume","/dashboard/applications","/dashboard/saved-jobs","/dashboard/recommendations","/dashboard/skill-gap","/dashboard/settings","/notifications","/jobs","/internships","/companies"]],
 recruiter:["recruiter1@jobbridge.demo",["/recruiter/dashboard","/recruiter/profile","/recruiter/jobs","/recruiter/jobs/create","/recruiter/applications"]],
 admin:["admin@jobbridge.demo",["/admin/dashboard","/admin/users","/admin/companies","/admin/jobs","/admin/internships","/admin/applications","/admin/skills","/admin/analytics","/admin/activity","/admin/messages","/admin/settings"]] };
const pub=await newCtx(); for(const u of ["/","/about","/contact","/login","/register","/forgot-password","/jobs","/companies"]) await visit(pub,u);
for(const [role,[email,paths]] of Object.entries(roles)){ console.log("\n== "+role); const p=await newCtx(); console.log("after login:",await login(p,email)); for(const u of paths) await visit(p,u); }
console.log("\nISSUES ("+issues.length+")"); [...new Set(issues)].forEach(i=>console.log(i)); await browser.close();
