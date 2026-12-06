import React, { useState } from "react";
import { Link } from "react-router-dom";
import AuthService from "../services/auth.service";
import { getFriendlyErrorMessage } from "../services/setup-interceptors";
import { passwordProblem } from "./ChangePasswordDialog";
import { logError } from "../utils/logError";
import logo from "../logo.png";

// Same rules as the rest of the app (no extra validation libraries).
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MOBILE_RE = /^[6-9]\d{9}$/;
const USERNAME_RE = /^[A-Za-z0-9._-]{3,20}$/;

const EMPTY = { username: "", firstname: "", lastname: "", mobilenum: "", email: "", password: "" };

const validate = (f) => {
  const e = {};
  if (!USERNAME_RE.test(f.username.trim())) e.username = "3 to 20 letters, numbers, dot, dash or underscore";
  if (!f.firstname.trim()) e.firstname = "Enter your first name";
  if (!f.lastname.trim()) e.lastname = "Enter your last name";
  if (!MOBILE_RE.test(f.mobilenum)) e.mobilenum = "Enter a 10-digit mobile number starting with 6–9";
  if (!EMAIL_RE.test(f.email.trim())) e.email = "Enter a valid email address";
  const pw = passwordProblem(f.password);
  if (pw) e.password = pw === "Enter a new password" ? "Enter a password" : pw;
  return e;
};

export default function Register() {
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [successful, setSuccessful] = useState(false);

  const set = (name) => (e) => {
    const value = name === "mobilenum" ? e.target.value.replace(/\D/g, "").slice(0, 10) : e.target.value;
    setForm((f) => ({ ...f, [name]: value }));
    setErrors((x) => ({ ...x, [name]: "" }));
  };

  const handleRegister = (e) => {
    e.preventDefault();
    if (saving) return;
    setMessage("");
    const found = validate(form);
    setErrors(found);
    if (Object.keys(found).length) return;
    setSaving(true);
    AuthService.register(
      form.username.trim(), form.email.trim(), form.password,
      form.firstname.trim(), form.lastname.trim(), form.mobilenum
    ).then(
      (response) => {
        setSuccessful(true);
        setMessage(response?.data?.message || "Account created. You can now log in.");
        setForm(EMPTY); // don't keep the password in memory
        setSaving(false);
      },
      (error) => {
        logError("Sign up failed", error);
        setSuccessful(false);
        setMessage(getFriendlyErrorMessage(error, "Could not create the account. Please try again."));
        setForm((f) => ({ ...f, password: "" }));
        setSaving(false);
      }
    );
  };

  const field = (name, label, type = "text", autoComplete) => (
    <div className="form-group">
      <label htmlFor={name}>{label}</label>
      <input id={name} name={name} type={type} autoComplete={autoComplete}
        className={`form-control${errors[name] ? " is-invalid" : ""}`}
        value={form[name]} onChange={set(name)} />
      {errors[name] && <div className="invalid-feedback">{errors[name]}</div>}
    </div>
  );

  return (
    <div className="col-md-12">
      <div className="card card-container">
        <div className="login-logo-band">
          <img src={logo} alt="Move My Bike" />
        </div>
        <h5 className="text-center mb-3">Create an account</h5>

        {!successful && (
          <form onSubmit={handleRegister} noValidate>
            {field("username", "Username", "text", "username")}
            {field("firstname", "First name", "text", "given-name")}
            {field("lastname", "Last name", "text", "family-name")}
            {field("mobilenum", "Mobile number", "tel", "tel-national")}
            {field("email", "Email", "email", "email")}
            {field("password", "Password", "password", "new-password")}
            <div className="form-group">
              <button className="btn btn-primary btn-block" disabled={saving}>
                {saving ? "Creating account…" : "Sign Up"}
              </button>
            </div>
          </form>
        )}

        {message && (
          <div className="form-group">
            <div className={successful ? "alert alert-success" : "alert alert-danger"} role="alert">
              {message}
            </div>
            {successful && (
              <div className="text-center">
                <Link to="/login">Go to Login</Link>
              </div>
            )}
          </div>
        )}
        {!successful && (
          <div className="text-center" style={{ fontSize: 14 }}>
            Already have an account? <Link to="/login">Login</Link>
          </div>
        )}
      </div>
    </div>
  );
}
