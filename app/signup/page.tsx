"use client";

import { type FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import PasswordField from "../_components/password-field";
import StudioAccessShell from "../_components/studio-access-shell";
import TurnstileWidget, {readTurnstileToken, resetTurnstile} from "../_components/turnstile-widget";
import {
  DISPLAY_NAME_MAX_LENGTH, USERNAME_PATTERN, isValidDisplayName, isValidEmail,
  normalizeEmail, normalizeUsername, passwordValidationError,
} from "../../features/auth/validation";

type Field = "fullName" | "email" | "username" | "password" | "confirmPassword";
type Check = { username:string; state:"available"|"taken"|"failed"; message:string };
const SERVICE_MESSAGE = "Account services are temporarily unavailable. Try again in a moment.";
const USERNAME_RULES = "3–30 characters: letters, numbers, dots or underscores.";

export default function SignupPage() {
  const router=useRouter();
  const [fullName,setFullName]=useState("");
  const [email,setEmail]=useState("");
  const [username,setUsername]=useState("");
  const [password,setPassword]=useState("");
  const [confirmPassword,setConfirmPassword]=useState("");
  const [check,setCheck]=useState<Check|null>(null);
  const [version,recheck]=useState(0);
  const [fields,setFields]=useState<Partial<Record<Field,string>>>({});
  const [problem,setProblem]=useState("");
  const [passwordAttempt,setPasswordAttempt]=useState(0);
  const [busy,setBusy]=useState(false);
  const [verifyEmail,setVerifyEmail]=useState("");
  const validName=USERNAME_PATTERN.test(username);
  const usernameCheck=check?.username===username?check:null;
  const usernameMessage=fields.username||usernameCheck?.message||
    (validName?"Checking availability…":username?USERNAME_RULES:"");

  useEffect(()=>{
    if(!validName)return;
    const controller=new AbortController();
    const timer=window.setTimeout(async()=>{
      try{
        const response=await fetch("/api/auth/username?username="+encodeURIComponent(username),{signal:controller.signal,cache:"no-store"});
        const result=await response.json();
        if(controller.signal.aborted)return;
        if(!response.ok||typeof result.available!=="boolean"){
          setCheck({username,state:"failed",message:"Could not check availability."});return;
        }
        setCheck({username,state:result.available?"available":"taken",message:result.available?"Username available.":"That username is taken."});
      }catch{
        if(!controller.signal.aborted)setCheck({username,state:"failed",message:"Could not check availability."});
      }
    },320);
    return ()=>{window.clearTimeout(timer);controller.abort();};
  },[username,validName,version]);

  function clearField(field:Field){
    setFields(previous=>({...previous,[field]:undefined}));
    setProblem("");
  }

  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy)return;
    const cleanName=fullName.trim(),cleanEmail=normalizeEmail(email);
    const errors:Partial<Record<Field,string>>={};
    if(!isValidDisplayName(cleanName))errors.fullName="Enter your full name.";
    if(!isValidEmail(cleanEmail))errors.email="Enter a valid email address.";
    if(!validName)errors.username=USERNAME_RULES;
    else if(usernameCheck?.state==="taken")errors.username="That username is taken. Choose another.";
    const passwordError=passwordValidationError(password);
    if(passwordError){errors.password=passwordError;setPasswordAttempt(attempt=>attempt+1);}
    if(password!==confirmPassword)errors.confirmPassword="Passwords don’t match.";
    setFields(errors);setProblem("");
    if(Object.keys(errors).length)return;
    await createAccount();
  }

  async function createAccount(){
    if(busy)return;
    const cleanName=fullName.trim(),cleanEmail=normalizeEmail(email);
    setBusy(true);
    try{
      const body=new FormData();
      const data={fullName:cleanName,email:cleanEmail,username,password,confirmPassword,turnstileToken:readTurnstileToken()};
      for(const [key,value] of Object.entries(data))body.set(key,value);
      const response=await fetch("/api/auth/signup",{method:"POST",body});
      const result=await response.json();
      if(!response.ok){
        resetTurnstile();
        const message=typeof result.error==="string"?result.error:"Could not create your account. Try again.";
        if(["fullName","email","username","password","confirmPassword"].includes(result.field)){
          setFields({[result.field]:message});
          if(result.field==="username"&&response.status===409)setCheck({username,state:"taken",message});
        }else setProblem(response.status===503?SERVICE_MESSAGE:message);
        return;
      }
      if(result.requiresVerification){setPassword("");setConfirmPassword("");setVerifyEmail(cleanEmail);}
      else {router.replace("/home");router.refresh();}
    }catch{resetTurnstile();setProblem(SERVICE_MESSAGE);}
    finally{setBusy(false);}
  }

  const alternate=<><span>Already have an account?</span> <Link href="/login">Log in</Link></>;
  if(verifyEmail)return <StudioAccessShell title="Check your email" description={<>Open the confirmation link we sent to <strong>{verifyEmail}</strong> to activate your account.</>}>
    <Link className="studio-access-submit" href="/login">Back to log in</Link>
  </StudioAccessShell>;

  return <StudioAccessShell layout="signup" title="Join Avenzo" description="Create an account and start sharing." alternate={alternate}>
    <form className="studio-access-form" onSubmit={submit}>
      <fieldset className="studio-access-fields" disabled={busy}>
        <label className="studio-access-field" htmlFor="signup-email"><span>Email</span><input id="signup-email" placeholder="you@example.com" type="email" autoComplete="email" value={email} onChange={e=>{setEmail(e.target.value);clearField("email");}} required aria-invalid={Boolean(fields.email)} aria-describedby={fields.email?"signup-email-error":undefined}/></label>
        {fields.email&&<p id="signup-email-error" className="studio-access-error" role="alert">{fields.email}</p>}
        <label className="studio-access-field" htmlFor="signup-full-name"><span>Full name</span><input id="signup-full-name" placeholder="Your name" autoComplete="name" value={fullName} onChange={e=>{setFullName(e.target.value);clearField("fullName");}} maxLength={DISPLAY_NAME_MAX_LENGTH} required aria-invalid={Boolean(fields.fullName)} aria-describedby={fields.fullName?"signup-name-error":undefined}/></label>
        {fields.fullName&&<p id="signup-name-error" className="studio-access-error" role="alert">{fields.fullName}</p>}
        <div className="studio-access-field">
          <label className="auth-label" htmlFor="signup-username">Username</label>
          <div className="studio-access-username"><span aria-hidden="true">@</span><input id="signup-username" placeholder="yourname" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={30} value={username} onChange={e=>{const next=normalizeUsername(e.target.value);if(next!==username){setUsername(next);setCheck(null);clearField("username");}}} required aria-invalid={Boolean(fields.username)||usernameCheck?.state==="taken"} aria-describedby="signup-username-note signup-username-status"/></div>
        </div>
        <div className="studio-access-field-note">
          <small id="signup-username-note">Your @username can’t be changed after signup.</small>
          <div id="signup-username-status" aria-live="polite" data-state={fields.username?"taken":usernameCheck?.state}>{usernameMessage}</div>
          {usernameCheck?.state==="failed"&&<button className="studio-access-link-button" type="button" onClick={()=>{setCheck(null);recheck(v=>v+1);}}>Retry check</button>}
        </div>
        <PasswordField id="new-password" motion="signup" feedbackAttempt={passwordAttempt} value={password} onChange={value=>{setPassword(value);clearField("password");clearField("confirmPassword");}} placeholder="At least 8 characters" autoComplete="new-password" label="Password" error={fields.password}/>
        <PasswordField id="confirm-password" value={confirmPassword} onChange={value=>{setConfirmPassword(value);clearField("confirmPassword");}} placeholder="Enter password again" autoComplete="new-password" label="Confirm password" error={fields.confirmPassword}/>
        <TurnstileWidget action="signup"/>
        {problem&&<p className="studio-access-status" role="alert">{problem}</p>}
        <button className="studio-access-submit" type="submit">{busy?"Creating account…":"Create account"}</button>
      </fieldset>
    </form>
  </StudioAccessShell>;
}
