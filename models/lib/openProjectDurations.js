const OPENPROJECT_TIME_FIELDS = {
  originalEstimate: { remote: 'estimatedTime', name: 'Estimated time (hours)' },
  remainingEstimate: { remote: 'remainingTime', name: 'Remaining time (hours)' },
};

// ISO 8601 duration as hours; OpenProject uses PT..H..M and P..D for days.
function isoDurationHours(value, precision = 100) {
  if (typeof value !== 'string') return undefined;
  const m = /^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(value);
  if (!m || value === 'P' || value === 'PT') return undefined;
  const [, d = 0, h = 0, min = 0, sec = 0] = m;
  return Math.round((Number(d) * 24 + Number(h) + Number(min) / 60 + Number(sec) / 3600) * precision) / precision;
}

const OPENPROJECT_PROGRESS_FIELD = { remote: 'percentageDone', name: 'Progress (%)' };

module.exports = { OPENPROJECT_TIME_FIELDS, OPENPROJECT_PROGRESS_FIELD, isoDurationHours };
