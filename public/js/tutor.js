(function(){
const form=document.getElementById('tutorForm'),answer=document.getElementById('answer');
const classSelect=document.getElementById('classLevel'),subjectSelect=document.getElementById('subjectSlug'),topicSelect=document.getElementById('topicId');
const podcastPlay=document.getElementById('podcastPlay'),podcastPause=document.getElementById('podcastPause'),podcastStop=document.getElementById('podcastStop');
const podcastRate=document.getElementById('podcastRate'),podcastVoice=document.getElementById('podcastVoice'),podcastTranscript=document.getElementById('podcastTranscript'),podcastStatus=document.getElementById('podcastStatus');
let currentTopicSummary='',podcastText='',availableVoices=[];
const speech=window.speechSynthesis;
const speechSupported=!!speech&&typeof window.SpeechSynthesisUtterance==='function';
async function api(url,options){const response=await fetch(url,{...options,headers:{'Content-Type':'application/json',...(window.MHS?.headers?.()||{}),...(options?.headers||{})}});const data=await response.json();if(!response.ok){const error=new Error(data.message||'Request failed');error.code=data.code;error.topic=data.topic;throw error;}return data;}
function selectedText(select){return select.options[select.selectedIndex]?.textContent||'';}
function values(){return {subject:selectedText(subjectSelect),topic:selectedText(topicSelect)};}
function syncPodcastText(){
 const parts=[];
 if(topicSelect.value)parts.push(selectedText(topicSelect)+'.');
 if(currentTopicSummary)parts.push(currentTopicSummary);
 const response=(answer.textContent||'').trim();
 if(response&&response!=='Your explanation will appear here.'&&response!=='Tutor is preparing an explanation…')parts.push(response);
 podcastText=parts.join('\n\n');
 podcastTranscript.textContent=podcastText||'Choose a topic to load its summary and transcript.';
}
function loadVoices(){
 if(!speechSupported)return;
 availableVoices=speech.getVoices();
 const selected=podcastVoice.value;
 podcastVoice.innerHTML='<option value="">Default browser voice</option>';
 availableVoices.forEach((voice,index)=>{
  const option=document.createElement('option');option.value=String(index);
  option.textContent=voice.name+' ('+voice.lang+')';podcastVoice.appendChild(option);
 });
 if(selected&&availableVoices[Number(selected)])podcastVoice.value=selected;
}
function setPodcastUnavailable(){
 [podcastPlay,podcastPause,podcastStop,podcastRate,podcastVoice].forEach(control=>{control.disabled=true;});
 podcastStatus.textContent='Speech playback is not supported in this browser. Read the transcript below instead.';
}
function playPodcast(){
 if(!speechSupported){setPodcastUnavailable();return;}
 syncPodcastText();
 if(!podcastText){podcastStatus.textContent='Choose a topic first.';return;}
 speech.cancel();
 const utterance=new SpeechSynthesisUtterance(podcastText);
 utterance.rate=Number(podcastRate.value)||1;
 const voiceIndex=podcastVoice.value===''?-1:Number(podcastVoice.value);
 if(voiceIndex>=0&&availableVoices[voiceIndex])utterance.voice=availableVoices[voiceIndex];
 utterance.onstart=()=>{podcastStatus.textContent='Playing lesson audio…';};
 utterance.onend=()=>{podcastStatus.textContent='Finished. You can replay the lesson.';};
 utterance.onerror=()=>{podcastStatus.textContent='Audio could not be played. The transcript remains available.';};
 speech.speak(utterance);
}
function pausePodcast(){
 if(!speechSupported)return;
 if(speech.paused){speech.resume();podcastStatus.textContent='Resuming lesson audio…';}
 else if(speech.speaking){speech.pause();podcastStatus.textContent='Audio paused.';}
}
function stopPodcast(){
 if(speechSupported)speech.cancel();
 podcastStatus.textContent='Audio stopped.';
}
function updateTopicTranscript(){
 const selected=topicSelect.options[topicSelect.selectedIndex];
 const topic=selected?.dataset?.summary||'';
 currentTopicSummary=topic;
 syncPodcastText();
}
async function recordLessonStarted(){
 const subject=selectedText(subjectSelect),topic=selectedText(topicSelect);
 if(!subject||!topic)return;
 try{await api('/api/tutor/milestones',{method:'POST',body:JSON.stringify({subject,topic,phase:'foundation',milestone_key:'lesson_started'})});await refresh();}catch(e){/* Progress recording must not block studying. */}
}
function applyLearnerClass(){
 try{const user=JSON.parse(sessionStorage.getItem('mhs_user')||'null');const value=String(user?.class||'').toUpperCase();if(/^S[1-6]$/.test(value))classSelect.value=value;}catch(e){}
}
async function loadSubjects(){subjectSelect.innerHTML='<option value="">Loading subjects…</option>';try{const data=await api('/api/study/subjects?class='+encodeURIComponent(classSelect.value));subjectSelect.innerHTML=(data.subjects||[]).map(s=>'<option value="'+String(s.slug).replace(/[^a-z0-9-]/gi,'')+'">'+String(s.name).replace(/[&<>"]/g,'')+'</option>').join('');await loadTopics();}catch(e){subjectSelect.innerHTML='<option value="">Subjects unavailable</option>';answer.textContent=e.message;syncPodcastText();}}
async function loadTopics(){const slug=subjectSelect.value;if(!slug){topicSelect.innerHTML='<option value="">Choose a subject</option>';currentTopicSummary='';syncPodcastText();return;}topicSelect.innerHTML='<option value="">Loading topics…</option>';try{const data=await api('/api/study/subject/'+encodeURIComponent(slug)+'?class='+encodeURIComponent(classSelect.value));topicSelect.innerHTML=(data.subject.topics||[]).map(t=>'<option value="'+String(t.id).replace(/[^a-z0-9-]/gi,'')+'" data-summary="'+String(t.summary||'').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;')+'">'+String(t.title).replace(/[&<>"]/g,'')+'</option>').join('');currentTopicSummary=topicSelect.options[topicSelect.selectedIndex]?.dataset?.summary||'';syncPodcastText();recordLessonStarted();}catch(e){topicSelect.innerHTML='<option value="">Topics unavailable</option>';answer.textContent=e.message;syncPodcastText();}}
async function refresh(){try{const data=await api('/api/tutor/milestones');const items=data.milestones||[];['foundation','practice','mastery'].forEach(phase=>{const el=document.getElementById(phase);el.classList.toggle('done',items.some(item=>item.phase===phase));});document.getElementById('progress').textContent=items.length+' learning milestone(s) recorded.';}catch(e){document.getElementById('progress').textContent='Sign in to load your private learning progress.';}}
classSelect.addEventListener('change',loadSubjects);subjectSelect.addEventListener('change',loadTopics);topicSelect.addEventListener('change',()=>{updateTopicTranscript();recordLessonStarted();});
form.addEventListener('submit',async e=>{e.preventDefault();answer.textContent='Tutor is preparing an explanation…';syncPodcastText();try{const data=await api('/api/tutor/teach',{method:'POST',body:JSON.stringify(Object.fromEntries(new FormData(form).entries()))});answer.textContent=data.reply;syncPodcastText();}catch(err){if(err.code==='ai_unavailable'&&err.topic){currentTopicSummary=err.topic.summary||currentTopicSummary;answer.textContent='AI tutor unavailable — self-guided mode\n\n'+err.topic.title+'\n'+err.topic.summary+'\n\nKey points: '+(err.topic.keyPoints||[]).join(', ')+'\n\nRead the summary, explain it in your own words, then save a milestone when you understand it.';syncPodcastText();}else{answer.textContent=err.message;syncPodcastText();}}});
podcastPlay.addEventListener('click',playPodcast);podcastPause.addEventListener('click',pausePodcast);podcastStop.addEventListener('click',stopPodcast);
if(speechSupported){loadVoices();speech.onvoiceschanged=loadVoices;podcastStatus.textContent='Browser speech is ready. Choose a topic, then press Play.';}else{setPodcastUnavailable();}
applyLearnerClass();loadSubjects();refresh();
})();