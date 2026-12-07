import React, { useState } from 'react';
import { Button, Stack, Tooltip } from '@mui/material';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import ShareIcon from '@mui/icons-material/Share';
import { enquiryMessage, mobileDigits } from '../utils/enquiryMessage';

// Copy the message, send it to the customer on WhatsApp, or share it through the device's
// share sheet (phones and some desktop browsers).
export default function EnquiryShareActions({ enquiry }) {
  const [copied, setCopied] = useState(false);
  const message = enquiryMessage(enquiry);
  const mobile = mobileDigits(enquiry.senderMobileNumber);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message);
    } catch (err) {
      // Clipboard API blocked (e.g. not https): fall back to a hidden textarea.
      const area = document.createElement('textarea');
      area.value = message;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      document.body.removeChild(area);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const share = () => {
    navigator.share({ title: 'MoveMyBike enquiry', text: message }).catch(() => { /* cancelled */ });
  };

  return (
    <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap' }}>
      <Button size="small" variant="outlined" startIcon={<ContentCopyIcon fontSize="small" />} onClick={copy}>
        {copied ? 'Copied' : 'Copy details'}
      </Button>
      <Tooltip title={mobile ? `Open WhatsApp to ${mobile} with this message` : 'No valid mobile number'}>
        <span>
          <Button size="small" variant="outlined" color="success" disabled={!mobile}
            startIcon={<WhatsAppIcon fontSize="small" />}
            href={mobile ? `https://wa.me/91${mobile}?text=${encodeURIComponent(message)}` : undefined}
            target="_blank" rel="noopener noreferrer">
            WhatsApp
          </Button>
        </span>
      </Tooltip>
      {canShare && (
        <Button size="small" variant="outlined" startIcon={<ShareIcon fontSize="small" />} onClick={share}>
          Share
        </Button>
      )}
    </Stack>
  );
}
