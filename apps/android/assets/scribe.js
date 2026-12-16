let unclearLines=new Set()
function speakerTranscript(response) {
  unclearLines.clear()
  const turns = []
  for (const word of response.words || []) {
    if (!word.text || word.type === 'audio_event') continue
    const previous = turns.at(-1)
    if (word.type === 'spacing' || !word.text.trim()) {
      if (previous) previous.text += word.text
      continue
    }
    const speaker = word.speaker_id || ''
    const pause=previous&&word.start-previous.end
    const newAction=pause>=0.4&&/(?:देना|करना|है|दो|दें|करो|लेना|चाहिए|dena|karna|hai|karo|please|tomorrow|today|[।.!?])\s*$/i.test(previous.text)
    if (!previous || previous.speaker !== speaker || word.start - previous.start > 30 || pause>=1.4 || newAction) {
      turns.push({speaker,weak:0,end:word.end, start: Math.floor(word.start || 0), text: word.text})
    } else {
      previous.end=word.end
      if (!/\s$/.test(previous.text) && /^[\p{L}\p{N}]/u.test(word.text)) previous.text += ' '
      previous.text += word.text
    }
    if(word.logprob<=-0.85)turns.at(-1).weak+=word.logprob<=-2?2:1
  }
  const labels = [...new Set(turns.map(t => t.speaker))]
  return turns.map(turn => {
    const time = [Math.floor(turn.start / 60), turn.start % 60].map(n => String(n).padStart(2,'0')).join(':')
    const label = turn.speaker ? 'Speaker ' + (labels.indexOf(turn.speaker) + 1) + ': ' : ''
    const line='[' + time + '] ' + label + turn.text.trim()
    if(turn.weak>=2)unclearLines.add(line)
    return line
  }).join('\n') || (response.text || '').trim()
}

async function transcribeFile(file, key) {
  const body = new FormData()
  body.append('file',file,file.name || (file.type.includes('mp4') ? 'meeting.mp4' : 'meeting.webm'))
  body.append('model_id','scribe_v2')
  body.append('diarize','true')
  body.append('timestamps_granularity','word')
  const response = await fetch('https://api.elevenlabs.io/v1/speech-to-text', {
    method:'POST', headers:{'xi-api-key': key}, body, credentials:'omit', redirect:'error', referrerPolicy:'no-referrer'
  })
  if (!response.ok) {
    const messages = {
      401:'Check your key, Speech to Text permissions and remaining credits.',
      402:'Check your ElevenLabs credit balance.',
      403:'Check the Speech to Text permission on your key.',
      413:'Choose a smaller recording.',
      422:'Check the recording format. Try MP3 or WAV.',
      429:'ElevenLabs is busy or your usage limit was reached. Check your account before retrying.'
    }
    throw new Error(messages[response.status] || 'ElevenLabs returned error ' + response.status + '. Check your request history before retrying.')
  }
  const transcript = speakerTranscript(await response.json())
  if (!transcript) throw new Error('No speech detected. Check the audio playback.')
  return transcript
}

function mountScribe(file, panel) {
  panel.innerHTML = '<h3>ElevenLabs transcription</h3><label for="scribeKey">ElevenLabs API key</label><input type="password" id="scribeKey" autocomplete="off" spellcheck="false" placeholder="Speech to Text key"><p class="muted">Your browser sends this recording and key directly to ElevenLabs. Credits may apply. Karya clears the key after use. Only send recordings you have permission to share.</p><button type="button" class="primary wide" id="scribeStart">Transcribe with ElevenLabs</button><p id="scribeStatus" role="status"></p><div id="scribeOutput"></div>'
  const keyField = $('scribeKey')
  const start = $('scribeStart')
  const status = $('scribeStatus')
  const output = $('scribeOutput')
  const transcript = $('trans')
  start.onclick = async () => {
    if (!keyField.value.trim()) {
      status.textContent = 'Enter your ElevenLabs Speech to Text key above.'
      keyField.focus()
      return
    }
    if (transcript.value.trim() && !confirm('Replace the current notes with the new transcript?')) return
    const controls = Array.from(p.querySelectorAll('input,button,textarea')).filter(control => !control.disabled)
    controls.forEach(control => control.disabled = true)
    const preventClose = event => event.preventDefault()
    p.addEventListener('cancel',preventClose)
    status.textContent = 'Transcribing… Keep this window open.'
    try {
      const request = transcribeFile(file,keyField.value.trim())
      keyField.value = ''
      transcript.value = await request
      start.hidden = true
      start.style.display = 'none'
      status.textContent = 'Transcript ready. Check the speaker labels and date, then choose Save & review tasks.'
      const exportButton = document.createElement('button')
      exportButton.className = 'accent'
      exportButton.textContent = 'Download Karya JSON'
      exportButton.onclick = () => download('meeting.karya.json',JSON.stringify({
        format:'karya-1', title:val('title') || 'Meeting',date:val('date') || day(),text:transcript.value
      },null,2))
      output.replaceChildren(exportButton)
    } catch (error) {
      status.textContent = error instanceof TypeError ? 'Connection failed. Check your network and ElevenLabs usage before retrying.' : error.message
    } finally {
      p.removeEventListener('cancel',preventClose)
      controls.forEach(control => control.disabled = false)
      status.scrollIntoView({block:'nearest'})
    }
  }
}
