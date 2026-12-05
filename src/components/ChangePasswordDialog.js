import React, { useState } from "react";
import {
  Alert, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle,
  IconButton, InputAdornment, TextField, Tooltip,
} from "@mui/material";
import Visibility from "@mui/icons-material/Visibility";
import VisibilityOff from "@mui/icons-material/VisibilityOff";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import userService from "../services/user.service";
import { getFriendlyErrorMessage } from "../services/setup-interceptors";

const MIN_LENGTH = 8;
const MAX_LENGTH = 40;

// Rules for a new password; returns the problem, or "" when it is fine.
export const passwordProblem = (pw) => {
  if (!pw) return "Enter a new password";
  if (pw.length < MIN_LENGTH) return `At least ${MIN_LENGTH} characters`;
  if (pw.length > MAX_LENGTH) return `At most ${MAX_LENGTH} characters`;
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return "Use letters and at least one number";
  if (/^\s|\s$/.test(pw)) return "No spaces at the start or end";
  return "";
};

// A rough strength hint for the person typing.
const strengthOf = (pw) => {
  if (!pw) return null;
  let score = 0;
  if (pw.length >= 10) score++;
  if (pw.length >= 14) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  if (score <= 2) return { label: "Weak", color: "#dc3545" };
  if (score <= 3) return { label: "Fair", color: "#b45309" };
  return { label: "Strong", color: "#198754" };
};

// A random 12-character temporary password (no look-alike characters such as 0/O or 1/l).
const generatePassword = () => {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz";
  const digits = "23456789";
  const symbols = "@#$%&*";
  const all = letters + digits + symbols;
  const pick = (set) => {
    const buf = new Uint32Array(1);
    window.crypto.getRandomValues(buf);
    return set[buf[0] % set.length];
  };
  for (;;) {
    let pw = "";
    for (let i = 0; i < 12; i++) pw += pick(all);
    if (/[A-Za-z]/.test(pw) && /\d/.test(pw)) return pw;
  }
};

// Messages for a failed save.
const saveErrorMessage = (err, mode) => {
  const status = err?.response?.status;
  const endpoint = mode === "self" ? "PUT /v1/admin/changePassword" : "PUT /v1/admin/updateUserPassword";
  if (status === 404 || status === 405) {
    return `Password update is not available on the server yet (${endpoint}). Ask the backend team to enable it.`;
  }
  if (mode === "self" && (status === 400 || status === 401)) {
    return err?.response?.data?.message || "Your current password is incorrect.";
  }
  if (status === 403) return "You are not allowed to change this password.";
  return getFriendlyErrorMessage(err, "Failed to update the password. Please try again.");
};

const PasswordField = ({ label, value, onChange, show, onToggle, autoComplete, error, helperText, autoFocus }) => (
  <TextField
    fullWidth variant="standard" margin="normal" label={label}
    type={show ? "text" : "password"} value={value} onChange={onChange}
    autoComplete={autoComplete} autoFocus={autoFocus}
    error={!!error} helperText={error || helperText || " "}
    inputProps={{ maxLength: MAX_LENGTH + 10 }}
    InputProps={{
      endAdornment: (
        <InputAdornment position="end">
          <IconButton size="small" onClick={onToggle} aria-label={show ? "Hide password" : "Show password"}>
            {show ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
          </IconButton>
        </InputAdornment>
      ),
    }}
  />
);

/**
 * Change-password dialog.
 *  mode="self":  the signed-in user changes their own password (current + new + confirm).
 *  mode="reset": an Admin sets a new password for `user` (new + confirm, or generate one).
 *  renderTrigger(open): renders the button that opens the dialog.
 *  onDone(message): success message for the page to show.
 */
export default function ChangePasswordDialog({ mode = "self", user, renderTrigger, onDone }) {
  const isReset = mode === "reset";
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [generated, setGenerated] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleOpen = () => {
    setCurrent(""); setNext(""); setConfirm("");
    setShow(false); setTouched(false); setSaveError(""); setGenerated(false); setCopied(false);
    setOpen(true);
  };
  // Clear the fields on close too, so no password stays in memory longer than needed.
  const handleClose = () => {
    if (saving) return;
    setOpen(false);
    setCurrent(""); setNext(""); setConfirm("");
  };

  const nextProblem = passwordProblem(next);
  const errors = {
    current: !isReset && !current ? "Enter your current password" : "",
    next: nextProblem || (!isReset && current && next === current ? "Must be different from the current password" : ""),
    confirm: !confirm ? "Re-enter the new password" : confirm !== next ? "Passwords don't match" : "",
  };
  const hasErrors = Object.values(errors).some(Boolean);
  const strength = strengthOf(next);

  const handleGenerate = () => {
    const pw = generatePassword();
    setNext(pw);
    setConfirm(pw);
    setShow(true);
    setGenerated(true);
    setCopied(false);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(next);
      setCopied(true);
    } catch (e) {
      setCopied(false);
    }
  };

  const handleSubmit = async () => {
    if (saving) return;
    setTouched(true);
    setSaveError("");
    if (hasErrors) return;
    try {
      setSaving(true);
      if (isReset) await userService.resetUserPassword(user.id, next);
      else await userService.changeOwnPassword(current, next);
      setOpen(false);
      setCurrent(""); setNext(""); setConfirm("");
      if (onDone) {
        onDone(isReset
          ? `Password reset for ${user.username}. Share it with them privately.`
          : "Your password has been changed. Use it the next time you log in.");
      }
    } catch (err) {
      console.error("Password update failed", err?.response?.status);
      setSaveError(saveErrorMessage(err, mode));
    } finally {
      setSaving(false);
    }
  };

  const showErr = (key) => (touched || (key === "confirm" && confirm) || (key === "next" && next) ? errors[key] : "");

  return (
    <>
      {renderTrigger(handleOpen)}
      <Dialog open={open} onClose={handleClose} fullWidth maxWidth="xs">
        <DialogTitle>{isReset ? `Reset password: ${user?.username ?? ""}` : "Change your password"}</DialogTitle>
        <DialogContent>
          {isReset && (
            <Alert severity="info" sx={{ mt: 1 }}>
              Set a new password for <b>{user?.username}</b>. Their old password stops working.
              Share the new one with them privately (not in a group chat or email).
            </Alert>
          )}
          {/* Hidden username so password managers save the right account. */}
          <input type="text" name="username" autoComplete="username" value={isReset ? (user?.username ?? "") : ""}
            readOnly hidden />

          {!isReset && (
            <PasswordField label="Current password" value={current} autoFocus
              onChange={(e) => { setCurrent(e.target.value); setSaveError(""); }}
              show={show} onToggle={() => setShow((s) => !s)} autoComplete="current-password"
              error={showErr("current")} />
          )}
          <PasswordField label="New password" value={next} autoFocus={isReset}
            onChange={(e) => { setNext(e.target.value); setGenerated(false); setCopied(false); setSaveError(""); }}
            show={show} onToggle={() => setShow((s) => !s)} autoComplete="new-password"
            error={showErr("next")}
            helperText={strength
              ? <span style={{ color: strength.color }}>Strength: {strength.label}</span>
              : `${MIN_LENGTH}+ characters, letters and at least one number`} />
          <PasswordField label="Confirm new password" value={confirm}
            onChange={(e) => { setConfirm(e.target.value); setSaveError(""); }}
            show={show} onToggle={() => setShow((s) => !s)} autoComplete="new-password"
            error={showErr("confirm")} />

          {isReset && (
            <div className="d-flex align-items-center mt-1" style={{ gap: 8 }}>
              <Button size="small" variant="outlined" onClick={handleGenerate}>Generate a strong password</Button>
              {generated && (
                <Tooltip title={copied ? "Copied" : "Copy password"}>
                  <Button size="small" startIcon={<ContentCopyIcon fontSize="small" />} onClick={handleCopy}>
                    {copied ? "Copied" : "Copy"}
                  </Button>
                </Tooltip>
              )}
            </div>
          )}

          {saveError && <Alert severity="error" sx={{ mt: 2 }}>{saveError}</Alert>}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={handleClose} disabled={saving}>Cancel</Button>
          <Button onClick={handleSubmit} variant="contained" disabled={saving}
            startIcon={saving ? <CircularProgress size={14} color="inherit" /> : null}>
            {saving ? "Saving..." : isReset ? "Reset password" : "Change password"}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
