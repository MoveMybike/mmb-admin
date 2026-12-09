import React from 'react';
import { FormControl, InputLabel, ListSubheader, MenuItem, Select } from '@mui/material';
import userService from '../services/user.service';
import { logError } from '../utils/logError';

// "Agent / Channel" filter for the booking lists, sent to the server as `agent`:
//   ''   = all bookings
//   'ON' = Online, no booking agent      'OF' = Offline, no booking agent
//   '<id>' = that booking agent's bookings (shown by short code: KCG, BZA, INTLIZEN …)

// The vendor list rarely changes: loaded once per page load and shared by every list.
let agentsPromise = null;
export const loadAgentsOnce = () => {
  if (!agentsPromise) {
    agentsPromise = userService.getAgents()
      .then((list) => (Array.isArray(list) ? list : []))
      .catch((err) => { logError('Failed to load booking agents', err); agentsPromise = null; return []; });
  }
  return agentsPromise;
};

const AgentFilterSelect = ({ value, onChange, id = 'agent-filter' }) => {
  const [agents, setAgents] = React.useState([]);
  React.useEffect(() => {
    let alive = true;
    loadAgentsOnce().then((list) => { if (alive) setAgents(list); });
    return () => { alive = false; };
  }, []);

  return (
    <FormControl variant="standard" sx={{ minWidth: 190 }}>
      <InputLabel id={`${id}-label`}>Agent / Channel</InputLabel>
      <Select labelId={`${id}-label`} id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        <MenuItem value="">All</MenuItem>
        <MenuItem value="ON">Online (no agent)</MenuItem>
        <MenuItem value="OF">Offline (no agent)</MenuItem>
        {agents.length > 0 && <ListSubheader>Booking agents</ListSubheader>}
        {agents.map((a) => (
          <MenuItem key={a.id} value={String(a.id)}>{a.shortCode} - {a.name}</MenuItem>
        ))}
      </Select>
    </FormControl>
  );
};

export default AgentFilterSelect;
