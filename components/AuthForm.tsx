"use client";

import { useState, type FormEvent } from "react";
import { z } from "zod";
import Link from "next/link";
import { toast } from "sonner";
import { ArrowRight, LoaderCircle, LockKeyhole } from "lucide-react";
import { useClerk, useSignIn, useSignUp } from "@clerk/nextjs";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Form } from "@/components/ui/form";
import FormField from "./FormField";

const authFormSchema = (type: FormType) => z.object({
  name: type === "sign-up" ? z.string().trim().min(3, "Use at least 3 characters.").max(100) : z.string().optional(),
  email: z.string().trim().email("Enter a valid email address."),
  password: type === "sign-up" ? z.string().min(8, "Use at least 8 characters.") : z.string().min(1, "Enter your password."),
});
function authError(error: unknown): string {
  if (typeof error === "object" && error !== null) {
    if ("errors" in error && Array.isArray(error.errors) && error.errors[0]) return authError(error.errors[0]);
    if ("longMessage" in error && typeof error.longMessage === "string") return error.longMessage;
    if ("message" in error && typeof error.message === "string") return error.message;
  }
  return "We couldn’t complete that step. Please try again.";
}
function checked(result: { error: unknown }) { if (result.error) throw new Error(authError(result.error)); }

function CustomAuthForm({ type }: { type: FormType }) {
  const clerk = useClerk();
  const { signIn } = useSignIn();
  const { signUp } = useSignUp();
  const formSchema = authFormSchema(type);
  const form = useForm<z.infer<typeof formSchema>>({ resolver: zodResolver(formSchema), defaultValues: { name: "", email: "", password: "" } });
  const isSignIn = type === "sign-in";
  const [step, setStep] = useState<"credentials" | "signup-code" | "signin-code" | "totp">("credentials");
  const [code, setCode] = useState("");
  const [verificationError, setVerificationError] = useState("");
  const [busy, setBusy] = useState(false);
  async function finish(source: typeof signIn | typeof signUp) {
    checked(await source.finalize({ navigate: async ({ session, decorateUrl }) => {
      if (session?.currentTask) throw new Error("Your account needs an additional verification step before the workspace can open.");
      toast.success(isSignIn ? "Welcome back. Let’s get practicing." : "Your account is ready. Your progress can now follow you.");
      window.location.assign(decorateUrl("/"));
    } }));
  }
  async function continueSignIn() {
    if (signIn.status === "complete") { await finish(signIn); return; }
    if (signIn.status === "needs_client_trust" || signIn.status === "needs_second_factor") {
      if (signIn.supportedSecondFactors?.some((factor) => factor.strategy === "email_code")) { checked(await signIn.mfa.sendEmailCode()); setStep("signin-code"); return; }
      if (signIn.supportedSecondFactors?.some((factor) => factor.strategy === "totp")) { setStep("totp"); return; }
    }
    throw new Error("An additional sign-in method is required for this account. Enable email/password and email-code verification in the account settings.");
  }
  async function onSubmit(data: z.infer<typeof formSchema>) {
    form.clearErrors("root");
    try {
      if (isSignIn) {
        checked(await signIn.password({ emailAddress: data.email, password: data.password }));
        await continueSignIn();
      } else {
        checked(await signUp.password({ emailAddress: data.email, password: data.password, unsafeMetadata: { displayName: data.name } }));
        if (signUp.missingFields.includes("first_name") || signUp.missingFields.includes("last_name")) {
          const [firstName, ...rest] = data.name!.trim().split(/\s+/);
          if (signUp.missingFields.includes("last_name") && !rest.length) throw new Error("Please enter your first and last name.");
          checked(await signUp.update({ firstName, lastName: rest.join(" ") || undefined }));
        }
        if (signUp.status === "complete") { await finish(signUp); return; }
        if (signUp.unverifiedFields.includes("email_address")) { checked(await signUp.verifications.sendEmailCode()); setStep("signup-code"); return; }
        throw new Error("Your account needs additional details. Check the required sign-up fields in the account settings.");
      }
    } catch (error) { form.setError("root", { message: authError(error) }); }
  }
  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    setBusy(true); setVerificationError("");
    try {
      if (step === "signup-code") {
        checked(await signUp.verifications.verifyEmailCode({ code: code.trim() }));
        if (signUp.status !== "complete") throw new Error("Your account still needs additional details. Return to sign-up and check your information.");
        await finish(signUp);
      } else {
        checked(step === "totp" ? await signIn.mfa.verifyTOTP({ code: code.trim() }) : await signIn.mfa.verifyEmailCode({ code: code.trim() }));
        await continueSignIn();
      }
    } catch (error) { setVerificationError(authError(error)); }
    finally { setBusy(false); }
  }
  async function resend() {
    if (busy) return; setBusy(true); setVerificationError("");
    try { checked(step === "signup-code" ? await signUp.verifications.sendEmailCode() : await signIn.mfa.sendEmailCode()); toast.success("A new verification code is on its way."); }
    catch (error) { setVerificationError(authError(error)); }
    finally { setBusy(false); }
  }
  if (step !== "credentials") return <div className="auth-form-wrap"><span className="eyebrow">ONE LAST STEP</span><h2>Make it yours.</h2><p className="auth-description">{step === "totp" ? "Enter the code from your authenticator app." : "Enter the verification code sent to " + form.getValues("email") + "."}</p><form className="auth-form" onSubmit={verify}><label className="label" htmlFor="verification-code">Verification code</label><input className="input" id="verification-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={(event) => setCode(event.target.value)} autoFocus />{verificationError && <p className="form-error" role="alert">{verificationError}</p>}<button className="primary-button auth-submit" type="submit" disabled={busy}>{busy ? <><LoaderCircle size={17} className="spin" />Just a moment…</> : <>Verify and continue<ArrowRight size={17} /></>}</button></form><div className="auth-verification-actions">{step !== "totp" && <button className="text-link" onClick={() => void resend()} disabled={busy}>Resend code</button>}<button className="text-link" disabled={busy} onClick={() => { void signIn.reset(); void signUp.reset(); setStep("credentials"); setCode(""); setVerificationError(""); }}>Use a different email</button></div><div className="auth-security"><LockKeyhole size={13} />A personal space for your preparation.</div></div>;

  return <div className="auth-form-wrap"><span className="eyebrow">{isSignIn ? "GOOD TO SEE YOU AGAIN" : "MAKE ROOM FOR YOUR NEXT CHAPTER"}</span><h2>{isSignIn ? "Welcome back." : "Your future starts here."}</h2><p className="auth-description">{isSignIn ? "A little practice today. A little more confidence tomorrow." : "Create your account. Start showing up for the role you want."}</p><Form {...form}><form onSubmit={form.handleSubmit(onSubmit)} className="auth-form" noValidate>{!isSignIn && <FormField control={form.control} name="name" label="Your name" placeholder="Alex Morgan" type="text" autoComplete="name" />}<FormField control={form.control} name="email" label="Email address" placeholder="you@example.com" type="email" autoComplete="email" /><FormField control={form.control} name="password" label="Password" placeholder={isSignIn ? "Enter your password" : "At least 8 characters"} type="password" autoComplete={isSignIn ? "current-password" : "new-password"} />{!isSignIn && <div id="clerk-captcha" />}{form.formState.errors.root && <p role="alert" className="form-error">{form.formState.errors.root.message}</p>}<button className="primary-button auth-submit" type="submit" disabled={form.formState.isSubmitting || !clerk.loaded}>{form.formState.isSubmitting ? <><LoaderCircle size={17} className="spin" />Just a moment…</> : <>{isSignIn ? "Sign in to your workspace" : "Create your account"}<ArrowRight size={17} /></>}</button></form></Form><p className="auth-switch">{isSignIn ? "New to PrepWise?" : "Already have an account?"} <Link href={isSignIn ? "/sign-up" : "/sign-in"}>{isSignIn ? "Create an account" : "Sign in"}<ArrowUpRightIcon /></Link></p><div className="auth-security"><LockKeyhole size={13} />A personal space for your preparation.</div></div>;
}

function ArrowUpRightIcon() { return <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M7 17 17 7M7 7h10v10" /></svg>; }


export default function AuthForm({ type }: { type: FormType }) {
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) return <div className="auth-form-wrap"><h2>Your practice, always here.</h2><p className="auth-description">Account sign-in is being set up. You can continue practicing without an account.</p><Link href="/" className="primary-button">Open your workspace<ArrowRight size={17} /></Link></div>;
  return <CustomAuthForm type={type} />;
}
