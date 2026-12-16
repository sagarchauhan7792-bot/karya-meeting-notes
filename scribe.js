function speakerTranscript(response) {
  const turns = []
  for (const word of response.words || []) {
    if (!word.text || word.type === 'audio_event') continue
    const previous = turns.at(-1)
    if (word.type === 'spacing' || !word.text.trim()) {
      if (previous) previous.text += word.text
      continue
    }
    const speaker = word.speaker_id || ''
    if (!previous || previous.speaker !== speaker || word.start - previous.start > 30) {
      turns.push({speaker, start: Math.floor(word.start || 0), text: word.text})
    } else {
      if (!/\s$/.test(previous.text) && /^[\p{L}\p{N}]/u.test(word.text)) previous.text += ' '
      previous.text += word.text
    }
  }
  const labels = [...new Set(turns.map(t => t.speaker))]
  return turns.map(turn => {
    const time = [Math.floor(turn.start / 60), turn.start % 60].map(n => String(n).padStart(2,'0')).join(':')
    const label = turn.speaker ? 'Speaker ' + (labels.indexOf(turn.speaker) + 1) + ': ' : ''
    return '[' + time + '] ' + label + turn.text.trim()
  }).join('\n') || (response.text || '').trim()
}

async function transcribeFile(file,language='hi') {
  const ext=file.name?.split('.').pop()|| (file.type.includes('mp4')?'m4a':'webm')
  const response=await fetch('/api/scribe?ext='+encodeURIComponent(ext)+'&lang='+language,{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file,redirect:'error'})
  if (!response.ok) {
    const messages = {
      401:'Sign in again.',424:'Check the backend ElevenLabs key and permission.',
      402:'Check your ElevenLabs credit balance.',
      403:'Refresh Karya to restore your session.',
      502:'Speech connection failed (502). Audio saved here. Check usage before retrying.',
      413:'Choose a smaller recording.',
      422:'Check the recording format. Try MP3 or WAV.',
      429:'ElevenLabs is busy or your usage limit was reached. Check your account before retrying.'
    }
    throw new Error(messages[response.status] || 'Speech request failed with status ' + response.status + '. Check your request history before retrying.')
  }
  const transcript = speakerTranscript(await response.json())
  if (!transcript) throw new Error('No speech detected. Check the audio playback.')
  return transcript
}

