import {launch,helpers,BASE,sleep} from "./lib.mjs";
let browser; const bad=[];
try {
const launched=await launch({width:390,height:800,isMobile:true,hasTouch:true}); browser=launched.browser; const {p}=launched; const h=helpers(p);
const roles=[["seeker1@jobbridge.demo",["/dashboard","/dashboard/profile","/dashboard/resume","/dashboard/applications","/dashboard/saved-jobs","/dashboard/recommendations","/dashboard/skill-gap","/dashboard/settings","/notifications"]],["recruiter1@jobbridge.demo",["/recruiter/dashboard","/recruiter/profile","/recruiter/jobs","/recruiter/jobs/create","/recruiter/applications"]],["admin@jobbridge.demo",["/admin/dashboard","/admin/users","/admin/companies","/admin/jobs","/admin/internships","/admin/applications","/admin/skills","/admin/analytics","/admin/activity","/admin/messages","/admin/settings"]]];
let currentWidth=390;
async function check(path){ await p.goto(BASE+path,{waitUntil:"networkidle0"}); await sleep(250); const r=await p.evaluate(()=>({sw:document.documentElement.scrollWidth,w:window.innerWidth})); if(r.sw>r.w+1) bad.push(`${currentWidth}px ${path} ${r.sw}>${r.w}`); }
for(const width of [320,390,768,1280]){
  currentWidth=width;
  await p.setViewport({width,height:800,isMobile:width<768,hasTouch:width<768});
  for(const u of ["/","/jobs","/internships","/companies","/login","/register","/about","/contact","/forgot-password"]) await check(u);
  const firstJob=await p.goto(BASE+"/jobs",{waitUntil:"networkidle0"}).then(()=>p.$$eval('a[href^="/jobs/"]',links=>links.map(a=>a.getAttribute("href")).find(Boolean)));
  if(firstJob) await check(firstJob);
  await check("/companies");
  const firstCompany=await p.$$eval('a[href^="/companies/"]',links=>links.map(a=>a.getAttribute("href")).find(Boolean));
  if(firstCompany) await check(firstCompany);
  for(const [email,paths] of roles){ await h.uiLogin(email); for(const u of paths) await check(u); }
}
console.log("pages with horizontal overflow by viewport:",bad.length?bad:"none");
} catch(error) { console.error("Mobile check could not complete:",error); bad.push("Mobile check completed without an unexpected error"); }
finally { await browser?.close(); }
if(bad.length) process.exitCode=1;
