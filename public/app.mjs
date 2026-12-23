import {mountMail} from '/mail.mjs';
import {mountAgentBuilder} from '/agent-builder.mjs';
import {session,platform} from '/platform.mjs';
let principal;
const themeStorageKey='relayforge.workspace.theme';
function readTheme(){try{return localStorage.getItem(themeStorageKey)==='dark'?'dark':'light';}catch{return 'light';}}
let theme=readTheme();
function applyTheme(next,persist=false){
 theme=next==='dark'?'dark':'light';
 document.body.classList.toggle('rf-dark',theme==='dark');
 if(persist)try{localStorage.setItem(themeStorageKey,theme)}catch{}
 document.querySelectorAll('[data-theme-toggle]').forEach(control=>{
  const dark=theme==='dark',label=dark?'Switch to light mode':'Switch to dark mode';
  control.textContent=dark?'☀':'☾';
  control.setAttribute('aria-label',label);
  control.setAttribute('title',label);
  control.setAttribute('aria-pressed',String(dark));
 });
}
document.addEventListener('click',event=>{
 if(event.target.closest('[data-theme-toggle]'))applyTheme(theme==='dark'?'light':'dark',true);
});
applyTheme(theme);

import {mountConnections} from '/connections.mjs';
import {mountMonitor} from '/monitor.mjs';
import {mountDag} from '/dag-ui.mjs';
import {TYPES,EVIDENCE} from '/core.mjs';
// BEGIN APPROVED CHARACTER UI — presentation simulations only.
// Original miniature vector interpretations for a private design concept.
(() => {
const art={
 'Wanda':{accent:'#ff91ba',svg:'<path d="M6 95L14 72L31 59L43 54H57L69 59L86 72L94 95Z" fill="#932347" stroke="#fa87ae" stroke-width="1.6"/><path d="M7 94L12 74L20 53L31 65L50 83L69 65L80 53L88 74L93 94H7Z" fill="#68213f" stroke="#b34f78"/><path d="M28 71L40 62L50 77L60 62L72 71L65 95H35Z" fill="#b32a58" stroke="#f579a4" stroke-width="1.2"/><path d="M33 73L43 78L50 89L57 78L67 73M38 90L50 96L62 90" fill="none" stroke="#f7a1bb" stroke-width="1.7"/><path d="M22 47Q14 28 24 17L38 8L50 12L62 8L76 17Q86 28 78 47L84 68L74 81L65 69L58 60H42L35 69L26 81L16 68Z" fill="#75334b" stroke="#d48491" stroke-width="1.4"/><path d="M25 39Q18 24 35 14L43 16M75 39Q82 24 65 14L57 16M20 51Q22 66 27 71M80 51Q78 66 73 71" fill="none" stroke="#c16d85" stroke-width="2.4" stroke-linecap="round"/><path d="M31 29L39 21H61L69 29V42L65 54L58 63L50 68L42 63L35 54L31 42Z" fill="#e7a28c" stroke="#ffcfb3" stroke-width="1.3"/><path d="M26 38L25 13L37 25L43 17L50 7L57 17L63 25L75 13L74 38L64 50L62 36L50 28L38 36L36 50Z" fill="#9f204e" stroke="#ff8ab7" stroke-width="1.8"/><path d="M28 21L36 30L44 23L50 14L56 23L64 30L72 21M38 33L50 25L62 33" fill="none" stroke="#ffc1d7" stroke-opacity=".8" stroke-width="1.3"/><path d="M36 38L44 35M56 35L64 38" stroke="#78344b" stroke-width="2" stroke-linecap="round"/><path d="M35 43Q40 39 45 43Q40 47 35 43ZM55 43Q60 39 65 43Q60 47 55 43Z" fill="#fff1ee" stroke="#7f3953"/><circle cx="40.5" cy="43" r="2" fill="#a12d62"/><circle cx="59.5" cy="43" r="2" fill="#a12d62"/><path d="M50 44L47 51H53M44 57Q50 60 56 57" fill="none" stroke="#a45662" stroke-width="1.65" stroke-linecap="round"/><path d="M45 59H55" stroke="#8a354d" stroke-width="1.5"/><path d="M14 77L25 70L31 78L25 89L12 90Z M86 77L75 70L69 78L75 89L88 90Z" fill="#7f234a" stroke="#f68eb4" stroke-width="1.3"/><circle cx="18" cy="82" r="10" fill="#e53587" opacity=".50"/><circle cx="82" cy="82" r="10" fill="#e53587" opacity=".50"/><circle cx="18" cy="82" r="7" fill="none" stroke="#ff8fbb" stroke-width="1.6"/><circle cx="82" cy="82" r="7" fill="none" stroke="#ff8fbb" stroke-width="1.6"/><path d="M18 75V89M11 82H25M82 75V89M75 82H89" stroke="#ffd9e9" stroke-width="1.2" stroke-linecap="round"/>'},
 'Stark':{accent:'#ffd37c',svg:'<path d="M18 86 L27 68 L43 61 H57 L74 68 L83 86 L81 94 H20Z" fill="#8d282a" stroke="#e39a5e"/><path d="M32 69 L40 79 H60 L68 69 L65 94 H35Z" fill="#bd3937" stroke="#e3b36e"/><circle cx="50" cy="82" r="10" fill="#86f4ff" opacity=".42"/><circle cx="50" cy="82" r="6" fill="#e4fcff" stroke="#7addf5"/><path d="M29 31 L35 19 H65 L71 31 L70 54 L62 65 H38 L30 54Z" fill="#b83230" stroke="#ffac66" stroke-width="2"/><path d="M38 27 L50 32 L62 27 L65 39 L62 53 L56 62 H44 L38 53 L35 39Z" fill="#e4ac52" stroke="#f9db91"/><path d="M37 40h10l-3 3h-7zM53 40h10v3h-7z" fill="#bff8ff"/><path d="M44 54h12" stroke="#7e462d" stroke-width="2"/>'},
 'Vision':{accent:'#afeddd',svg:'<path d="M20 91 L27 67 L40 60 H61 L75 67 L82 91Z" fill="#315e69" stroke="#87b7b2"/><path d="M30 65 L50 76 L70 65 L72 92 H29Z" fill="#c3ab55"/><path d="M32 24 L50 19 L68 24 L73 40 L66 57 L56 67 H44 L34 57 L27 40Z" fill="#a54c70" stroke="#f2a4b4"/><path d="M29 33 L39 24 L43 32 L38 53 L30 44ZM71 33 L61 24 L57 32 L62 53 L70 44Z" fill="#384b72"/><path d="M50 29 L55 36 L50 43 L45 36Z" fill="#e9e59b" stroke="#ffffc7"/><path d="M35 43h9M56 43h9" stroke="#d7fff6" stroke-width="2.5" stroke-linecap="round"/><path d="M44 56h12" stroke="#622d50" stroke-width="2"/>'},
 'Banner':{accent:'#95f5a2',svg:'<path d="M9 94V80Q11 66 29 61L42 57H58L71 61Q89 66 91 80V94Z" fill="#325e45" stroke="#8bd99a" stroke-width="1.6"/><path d="M12 94V81L23 68L36 65L46 84L39 94Z" fill="#77ae71"/><path d="M88 94V81L77 68L64 65L54 84L61 94Z" fill="#77ae71"/><path d="M32 62L42 70L50 80L58 70L68 62L74 94H26Z" fill="#5d3b79" stroke="#ab83c0"/><path d="M38 64L50 74L62 64L60 76L50 86L40 76Z" fill="#403251"/><path d="M28 37L28 28L33 21L43 17L54 17L65 21L72 30V37L76 41L74 50L70 52L67 60L60 67L50 71L40 67L33 60L30 52L26 50L24 41Z" fill="#6fb779" stroke="#b4efa9" stroke-width="1.5"/><path d="M28 36L24 27L30 20L41 13L53 14L65 12L75 21L77 30L72 40L66 28L60 25L54 28L47 24L37 28L33 39Z" fill="#263a2d" stroke="#54795a" stroke-width="1.2"/><path d="M32 34L42 31L46 35M54 35L58 31L68 34" fill="none" stroke="#365c3e" stroke-width="3" stroke-linecap="round"/><rect x="31" y="38" width="17" height="13" rx="3" fill="#486f56" fill-opacity=".4" stroke="#263e33" stroke-width="2.2"/><rect x="52" y="38" width="17" height="13" rx="3" fill="#486f56" fill-opacity=".4" stroke="#263e33" stroke-width="2.2"/><path d="M48 43H52" stroke="#263e33" stroke-width="2"/><path d="M36 41H44M56 41H64" stroke="#d8ffd6" stroke-width="2" stroke-linecap="round"/><path d="M50 44L47 53H53M43 60Q50 57 57 60" fill="none" stroke="#35563c" stroke-width="2" stroke-linecap="round"/><path d="M37 55L41 60M63 55L59 60" stroke="#529c61" stroke-width="1.5"/><path d="M19 76L27 81M81 76L73 81" stroke="#a4df96" stroke-width="2" stroke-linecap="round"/><path d="M11 85L18 81L24 85V92H11Z M89 85L82 81L76 85V92H89Z" fill="#669c67" stroke="#b1e2a1"/>'},
 'Thor':{accent:'#9eeaff',svg:'<path d="M9 94L17 62L36 55H64L83 62L91 94Z" fill="#a92e3e" stroke="#f17d82" stroke-width="1.6"/><path d="M18 68L34 61L40 60L50 71L60 60L66 61L82 68L72 94H28Z" fill="#354c63" stroke="#90adca" stroke-width="1.5"/><path d="M29 33Q22 18 38 14L50 10L62 14Q78 18 71 33L76 66L65 68L60 41H40L35 68L24 66Z" fill="#ba8545" stroke="#f8d18b" stroke-width="1.3"/><path d="M31 29L40 23H60L69 29V45L65 57L57 66H43L35 57L31 45Z" fill="#eeb48d" stroke="#ffd5aa" stroke-width="1.3"/><path d="M29 36L23 25L17 14L31 20L33 10L42 20L50 14L58 20L67 10L69 20L83 14L77 25L71 36L63 30H37Z" fill="#a0b9cc" stroke="#d9f2ff" stroke-width="1.6"/><path d="M50 17L56 24L50 30L44 24Z" fill="#e2f5ff" stroke="#6f9cb8"/><path d="M35 40L44 38M56 38L65 40" stroke="#714f3e" stroke-width="2.3" stroke-linecap="round"/><path d="M37 43H44M56 43H63" stroke="#b2edff" stroke-width="2.5" stroke-linecap="round"/><path d="M49 43L47 49H53" fill="none" stroke="#a26f56" stroke-width="1.6"/><path d="M36 51L41 56L50 54L59 56L64 51L61 62L55 68H45L39 62Z" fill="#bb8951" stroke="#e4b678"/><path d="M45 57H55" stroke="#75482e" stroke-width="1.8" stroke-linecap="round"/><circle cx="34" cy="72" r="7" fill="#adc8d9" stroke="#eaf8ff"/><circle cx="66" cy="72" r="7" fill="#adc8d9" stroke="#eaf8ff"/><circle cx="42" cy="86" r="5" fill="#829daf" stroke="#c1d9ed"/><circle cx="58" cy="86" r="5" fill="#829daf" stroke="#c1d9ed"/><path d="M82 67L76 88" stroke="#85583d" stroke-width="5" stroke-linecap="round"/><path d="M73 56L91 61L87 73L69 68Z" fill="#bccedb" stroke="#edf9ff" stroke-width="1.4"/><path d="M83 51L92 55L86 59L96 62L87 65" fill="none" stroke="#a5f2ff" stroke-width="2" stroke-linecap="round"/>'},
 'Doctor Doom':{accent:'#b3e1a9',svg:'<path d="M8 94 L20 64 L33 45 L25 36 L28 18 L50 7 L72 18 L75 36 L67 45 L80 64 L92 94Z" fill="#2d533b" stroke="#92ba83" stroke-width="2"/><path d="M17 91 L33 60 L43 67 L37 94M83 91L67 60L57 67L63 94" fill="#162d25" stroke="#577d62"/><path d="M32 27 L50 21 L68 27 L69 45 L61 63 L50 70 L39 63 L31 45Z" fill="#a0b2b4" stroke="#eef1dd" stroke-width="2"/><path d="M35 35 L47 36 L44 43 H35ZM53 36 L65 35 V43 H56Z" fill="#0b1820"/><path d="M47 38h-9M53 38h9" stroke="#b6faff" stroke-width="2"/><path d="M50 44 L45 50 H55Z" fill="#465b60"/><path d="M39 53 L61 53 L58 61 L42 61Z" fill="#354951" stroke="#c0cecb"/><path d="M45 54v7M50 54v7M55 54v7" stroke="#96b1b0"/><circle cx="50" cy="77" r="7" fill="#b9a16a" stroke="#e7d29f"/>'},
 'Doctor Strange':{accent:'#f8aa6b',svg:'<path d="M4 95L12 66L32 55H68L88 66L96 95Z" fill="#a13448" stroke="#ea945a" stroke-width="1.6"/><path d="M11 68L10 48L32 62L50 80L68 62L90 48L89 68L75 93H25Z" fill="#7f253e" stroke="#e97e6b"/><path d="M29 70L40 58L50 74L60 58L71 70L67 95H33Z" fill="#264967" stroke="#7199b9"/><path d="M36 67L43 72L50 88L57 72L64 67M38 88H62" fill="none" stroke="#77b1cb" stroke-width="2"/><path d="M30 28L37 18L50 15L63 18L70 28V43L66 55L58 65L50 69L42 65L34 55L30 43Z" fill="#dba484" stroke="#fbd1aa"/><path d="M28 38L26 24L32 14L45 8L59 11L69 14L75 24L71 40L64 28L57 22L45 26L37 25Z" fill="#29303e" stroke="#68737e"/><path d="M28 28L35 22L33 39M72 28L65 22L67 39" stroke="#c5d3d9" stroke-width="4"/><path d="M35 37L44 34M56 34L65 37" stroke="#684638" stroke-width="2.3" stroke-linecap="round"/><path d="M36 43Q41 39 46 43M54 43Q59 39 64 43" stroke="#342e39" stroke-width="2" fill="none"/><path d="M49 43L46 50H54M44 54L50 56L56 54" stroke="#835849" stroke-width="1.5" fill="none"/><path d="M37 52L43 57L50 56L57 57L63 52L59 65L50 70L41 65Z" fill="#4a3b3c"/><circle cx="50" cy="80" r="8" fill="#bd9661" stroke="#f6d090"/><path d="M43 80L50 75L57 80L50 85Z" fill="#7ceed8"/><g fill="none" stroke="#ffc37a" stroke-width="1.4"><circle cx="16" cy="75" r="12"/><circle cx="16" cy="75" r="8"/><path d="M16 63L25 80L7 80Z"/></g>'},
 'Shuri':{accent:'#c2a5ff',svg:'<path d="M9 95L18 70L32 60L43 56H57L69 60L82 70L91 95Z" fill="#242044" stroke="#aa8ef7" stroke-width="1.5"/><path d="M13 87L22 72L35 66L42 76L34 94H17Z M87 87L78 72L65 66L58 76L66 94H83Z" fill="#4d3979" stroke="#bc9fff"/><path d="M33 65L42 61L50 76L58 61L67 65L62 95H38Z" fill="#201a39"/><path d="M33 71L42 75L50 88L58 75L67 71M40 91H60" stroke="#c7afff" stroke-width="2" fill="none"/><path d="M30 27L36 17L48 14L59 15L70 26L72 42L69 53L61 62L50 67L39 62L31 53L28 42Z" fill="#966247" stroke="#e2ae8c" stroke-width="1.2"/><path d="M29 37L23 24L26 14L36 7L47 9L51 7L64 9L73 17L77 29L71 38L66 25L59 21L52 24L43 20L35 26Z" fill="#252338" stroke="#6d5073"/><path d="M27 27L20 34L22 55L28 59L29 46L25 43M72 30L80 37L78 53L72 59L70 44" fill="#29233e" stroke="#85648f" stroke-width="1.1"/><path d="M28 14L37 10L40 17L48 12L53 18L61 12L69 17M31 21L39 17L45 21L52 16L64 22" stroke="#8b638c" fill="none" stroke-width="1.4" stroke-linecap="round"/><path d="M34 36L44 33L47 36M53 36L56 33L66 36" fill="none" stroke="#47303a" stroke-width="2.2" stroke-linecap="round"/><path d="M35 42Q40 38 45 42Q40 45 35 42ZM55 42Q60 38 65 42Q60 45 55 42Z" fill="#f6e5ed" stroke="#4b3038"/><circle cx="40" cy="42" r="2" fill="#302338"/><circle cx="60" cy="42" r="2" fill="#302338"/><path d="M50 42L47 50H53M44 56Q50 60 56 56" fill="none" stroke="#5f3d40" stroke-width="1.8" stroke-linecap="round"/><g fill="#d1b4ff"><circle cx="34" cy="50" r="1.8"/><circle cx="38" cy="52" r="1.4"/><circle cx="66" cy="50" r="1.8"/><circle cx="62" cy="52" r="1.4"/></g><path d="M14 77L26 71L31 83L22 94H12Z M86 77L74 71L69 83L78 94H88Z" fill="#6d4f9b" stroke="#d5b7ff" stroke-width="1.5"/><circle cx="20" cy="82" r="5.4" fill="#b48aff" stroke="#f3e5ff"/><circle cx="80" cy="82" r="5.4" fill="#b48aff" stroke="#f3e5ff"/>'},
 'Black Panther':{accent:'#c6adff',svg:'<path d="M8 94L17 72L37 55H63L83 72L92 94Z" fill="#252538" stroke="#aaa0ce" stroke-width="1.6"/><path d="M17 81L29 69L42 67L50 77L58 67L71 69L83 81L77 94H23Z" fill="#36304a"/><path d="M28 38L24 12L39 23L50 18L61 23L76 12L72 38L68 55L59 66L50 70L41 66L32 55Z" fill="#333145" stroke="#b6abd5" stroke-width="2"/><path d="M28 23L36 31L39 27L50 23L61 27L64 31L72 23M33 47L39 54L50 60L61 54L67 47M34 31L46 36L50 32L54 36L66 31" stroke="#9386c0" stroke-width="1.5" fill="none"/><path d="M32 37L46 40L43 45L33 43ZM68 37L54 40L57 45L67 43Z" fill="#d9d1ff" stroke="#c5b3ff" stroke-width="1.5"/><path d="M50 47L45 52H55Z" fill="#9284b1"/><path d="M43 59H57" stroke="#675d90" stroke-width="2"/><path d="M27 70L34 82L42 73L50 86L58 73L66 82L73 70" fill="none" stroke="#d7c8f4" stroke-width="3"/><path d="M20 85L29 92M80 85L71 92" stroke="#b195e7" stroke-width="2"/>'},
 'Spider-Man':{accent:'#ff8f98',svg:'<path d="M8 94L17 69L39 59H61L83 69L92 94Z" fill="#325783" stroke="#82addd" stroke-width="1.6"/><path d="M28 65L40 61L50 78L60 61L72 65L65 94H35Z" fill="#bd3e4d" stroke="#eb7b88"/><path d="M32 70L50 88L68 70M50 78V94" fill="none" stroke="#623444" stroke-width="1.4"/><path d="M29 31L33 23L41 17L50 15L59 17L67 23L71 31V48L66 60L57 68H43L34 60L29 48Z" fill="#bd3e4d" stroke="#f09a9e" stroke-width="1.6"/><path d="M50 16V67M30 41H70M34 25L65 61M66 25L35 61M30 34Q50 45 70 34M30 48Q50 57 70 48M35 58Q50 64 65 58" fill="none" stroke="#743041" stroke-width="1.15"/><path d="M32 35L48 42L43 56L33 52L30 43ZM68 35L52 42L57 56L67 52L70 43Z" fill="#f4fafc" stroke="#242b43" stroke-width="2.7"/><path d="M36 43L44 46L40 51M64 43L56 46L60 51" fill="none" stroke="#b0d9ee" stroke-width="1.5"/><path d="M46 80L50 75L54 80L51 84L54 90H46L49 84ZM42 78L48 82L42 86M58 78L52 82L58 86" fill="#24283b" stroke="#24283b" stroke-width="1.7"/>'},
 'Captain America':{accent:'#a1d8ff',svg:'<path d="M8 94L16 67L39 57H61L84 67L92 94Z" fill="#365b87" stroke="#a5c8ec" stroke-width="1.6"/><path d="M26 72L40 61H60L74 72L68 95H32Z" fill="#334d76" stroke="#88a7cf"/><path d="M39 85H61V94H39Z" fill="#eef3fa"/><path d="M45 85H50V94H45Z M55 85H60V94H55Z" fill="#b44648"/><path d="M31 29L36 20L50 16L64 20L69 29V47L64 58L56 67H44L36 58L31 47Z" fill="#d9a88c" stroke="#f6d2b7"/><path d="M29 43L26 30L30 21L40 15L50 12L60 15L70 21L74 30L71 43L62 50L56 38H44L38 50Z" fill="#3e6493" stroke="#a2c4e6" stroke-width="1.7"/><path d="M45 33L50 21L55 33M47 29H53" fill="none" stroke="#f6f8ff" stroke-width="2.6"/><path d="M27 32L21 29L24 41L30 43M73 32L79 29L76 41L70 43" fill="#e1e9f3" stroke="#93a8c5"/><path d="M37 43H44M56 43H63" stroke="#304561" stroke-width="2.4" stroke-linecap="round"/><path d="M49 43L47 51H53M44 58H56" stroke="#865a4d" stroke-width="1.6" fill="none" stroke-linecap="round"/><path d="M50 68L53 76L62 76L55 81L58 89L50 84L42 89L45 81L38 76L47 76Z" fill="#f3f8ff"/><circle cx="79" cy="78" r="18.5" fill="#b7464c" stroke="#ffd4d7" stroke-width="1.6"/><circle cx="79" cy="78" r="13" fill="#eaf4ff"/><circle cx="79" cy="78" r="8.5" fill="#b7464c"/><circle cx="79" cy="78" r="5.7" fill="#3b659c"/><path d="M79 72L81 76H85L82 79L83 83L79 81L75 83L76 79L73 76H77Z" fill="#fff"/>'}
};
const castingArms={
 Wanda:'<path d="M65 64Q77 58 80 48L94 39" fill="none" stroke="#90274f" stroke-width="12" stroke-linecap="round"/><path d="M93 39L97 31M93 39L100 38M93 39L99 46" stroke="#f8a68f" stroke-width="3.5" stroke-linecap="round"/><circle cx="94" cy="39" r="9" fill="#ff489b" opacity=".46"/><circle cx="94" cy="39" r="4.5" fill="#ffd7e9"/>',
 Stark:'<path d="M66 65L79 59L87 46" fill="none" stroke="#7d272a" stroke-width="15" stroke-linecap="round"/><path d="M73 60L87 46" fill="none" stroke="#d04b39" stroke-width="10" stroke-linecap="round"/><path d="M86 45L94 34L100 38L98 52L89 54Z" fill="#ba3b30" stroke="#ffd18a" stroke-width="2"/><circle cx="94" cy="43" r="8" fill="#80f2ff" opacity=".45"/><circle cx="94" cy="43" r="4.5" fill="#edffff"/>',
 Banner:'<path d="M65 67L79 68L89 59" fill="none" stroke="#75b579" stroke-width="16" stroke-linecap="round"/><rect x="85" y="49" width="13" height="16" rx="4" fill="#93df87" stroke="#c6f4b0"/>',
 Thor:'<path d="M63 66L77 52L88 37" stroke="#d5a784" stroke-width="10" stroke-linecap="round" fill="none"/><path d="M83 44L92 25" stroke="#98704b" stroke-width="6" stroke-linecap="round"/><path d="M82 17L100 24L96 35L78 28Z" fill="#a6c1d5" stroke="#e3fbff" stroke-width="2"/><path d="M95 11L91 18L99 19L94 27" fill="none" stroke="#d1f6ff" stroke-width="2"/>',
 Vision:'<path d="M68 67L82 58L93 48" fill="none" stroke="#4c7582" stroke-width="9" stroke-linecap="round"/><circle cx="95" cy="45" r="5" fill="#fff7a8"/>',
 'Doctor Doom':'<path d="M65 66L80 57L94 43" fill="none" stroke="#456c50" stroke-width="13" stroke-linecap="round"/><circle cx="95" cy="41" r="8" fill="#91ff9f" opacity=".65"/>'
};
let portraitId=0;
function enhanceVector(svg,id){const defs=[];const fillMap=new Map();const shade=(h,m,add=0)=>'#'+[1,3,5].map(i=>Math.max(0,Math.min(255,Math.round(parseInt(h.slice(i,i+2),16)*m+add))).toString(16).padStart(2,'0')).join('');const data=svg.replace(/fill="(#[0-9a-fA-F]{6})"/g,(m,h)=>{if(h.toLowerCase()==='#ffffff'||h.toLowerCase()==='#fff')return m;let v=fillMap.get(h);if(!v){v=id+'-g'+fillMap.size;fillMap.set(h,v);defs.push('<linearGradient id="'+v+'" x1="0" y1="0" x2="1" y2="1"><stop stop-color="'+shade(h,1.16,18)+'"/><stop offset=".52" stop-color="'+h+'"/><stop offset="1" stop-color="'+shade(h,.64)+'"/></linearGradient>')}return 'fill="url(#'+v+')"'});return '<defs>'+defs.join('')+'</defs>'+data;}
function character(name, size=100,cast=false,direction=1){const a=art[name],ns='http://www.w3.org/2000/svg';const svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 100 100');svg.setAttribute('width',size);svg.setAttribute('height',size);svg.setAttribute('role','img');svg.setAttribute('aria-label',name+' original miniature');const id='portrait'+(++portraitId);svg.innerHTML='<defs><radialGradient id="'+id+'-back"><stop stop-color="'+a.accent+'" stop-opacity=".28"/><stop offset="1" stop-color="#0b1724"/></radialGradient></defs><rect x="4" y="4" width="92" height="92" rx="18" fill="url(#'+id+'-back)" stroke="'+a.accent+'" stroke-width="1.4" stroke-opacity=".85"/><circle cx="50" cy="50" r="43" fill="none" stroke="'+a.accent+'" stroke-opacity=".22" stroke-dasharray="1 5"/><path d="M9 25V13Q9 9 13 9H25M75 9H87Q91 9 91 13V25M9 75V87Q9 91 13 91H25M75 91H87Q91 91 91 87V75" fill="none" stroke="'+a.accent+'" stroke-width="1.5" stroke-opacity=".7"/>'+(cast?'<g transform="'+(direction<0?'translate(100 0) scale(-1 1)':'translate(0 0)')+'">'+enhanceVector(a.svg,id)+castingArms[name]+'</g>':enhanceVector(a.svg,id));return svg}
const route=['Wanda','Stark','Vision','Banner','Thor','Doctor Doom'];
const roles=['ORCHESTRATE','ANALYSE','VERIFY','RECOVER','APPROVE','RED TEAM'];
const messages=[
 ['Wanda','Stark','Classify this incoming request and identify the right route.'],
 ['Stark','Vision','Urgent route selected. Verify the supporting information before we proceed.'],
 ['Vision','Banner','One source matched. Check the read-only connector and recover any transient failure.'],
 ['Banner','Thor','Connector recovered. Review the proposed action before any external write.'],
 ['Thor','Doctor Doom','Review the proposed action and evidence for safety gaps. Do not execute it.']
];
const reserves=[
 ['Doctor Strange','Wanda','Dispatch failover','Preserve task and run IDs'],
 ['Shuri','Stark','Alternate analyst','Use the same model and schema policy'],
 ['Black Panther','Vision','Evidence verification','Read-only; cite sources or abstain'],
 ['Spider-Man','Banner','Connector recovery','Retry only safe reads; preserve checkpoint'],
 ['Captain America','Thor','Policy review','Prepare for operator; never self-approve']
];
const availableTools=['Gmail (read-only)','Knowledge base / RAG','Account API (read-only)','Memory / checkpoint','MCP tool (simulated)','Human approval'];
const mapping=new Map(reserves.map(([n,p])=>[p,n]));const links=new Map();
window.relayForgePortrait=character;
window.mountReserveAgents=(root)=>{
 const grid=root.querySelector('#agent-cards');const mail=root.querySelector('.mail-pipeline');if(!grid&&!mail)return;
 const section=document.createElement('section');section.className='card reserve-team';section.innerHTML='<div class="cardhead"><div><p class="overline">AGENT POOL / CONFIGURABLE DESIGN</p><h2>Reserve agents & connections</h2></div><span class="pill">5 STANDBY SPECIALISTS</span></div><p class="bodycopy">Preview connections here. To configure real agent tools and memory, open Mission control and select an AI node.</p><div class="reserve-grid"></div><div class="reserve-config"><div><p class="overline">CONNECT A ROLE</p><label>Primary agent<select id="reserve-primary"></select></label></div><div><label>Connection type<select id="reserve-tool"></select></label></div><button class="primary" id="reserve-add">＋ Add connection</button><button class="outline" id="reserve-simulate">Preview safe failover</button></div><div id="reserve-map" class="reserve-map"></div><div id="reserve-status" class="muted" role="status">Design simulation only. No account, tool, model, or live workflow is connected.</div>';
 if(grid)grid.after(section);else mail.after(section);
 const cardGrid=section.querySelector('.reserve-grid');
 for(const [n,primary,role,desc] of reserves){const card=document.createElement('div');card.className='reserve-card';card.style.setProperty('--character',art[n].accent);const head=document.createElement('div');head.className='reserve-head';head.append(character(n,64));const inf=document.createElement('div');const b=document.createElement('b');b.textContent=n;const lab=document.createElement('small');lab.textContent='STANDBY FOR '+primary.toUpperCase();inf.append(b,lab);head.append(inf);const title=document.createElement('strong');title.textContent=role;const p=document.createElement('p');p.textContent=desc;const sel=document.createElement('button');sel.className='outline';sel.textContent='Use as fallback';sel.onclick=()=>{mapping.set(primary,n);display();section.querySelector('#reserve-status').textContent=primary+' → '+n+' standby configured for this preview.'};card.append(head,title,p,sel);cardGrid.append(card);}
 const primary=section.querySelector('#reserve-primary'),tool=section.querySelector('#reserve-tool'),out=section.querySelector('#reserve-map'),status=section.querySelector('#reserve-status');
 for(const n of route){const o=document.createElement('option');o.textContent=n;primary.append(o)}
 for(const n of availableTools){const o=document.createElement('option');o.textContent=n;tool.append(o)}
 function display(){out.replaceChildren();for(const n of route){const row=document.createElement('div');row.className='reserve-map-row';const head=document.createElement('b');head.textContent=n;const fallback=document.createElement('span');fallback.className='fallback-link';fallback.textContent=mapping.has(n)?'⇢ '+mapping.get(n)+' (standby)':'⇢ No standby assigned';const pills=document.createElement('div');for(const k of links.get(n)||[]){const b=document.createElement('button');b.className='connector-pill';b.textContent=k+' ×';b.title='Remove '+k;b.onclick=()=>{links.get(n).delete(k);display()};pills.append(b)}row.append(head,fallback,pills);out.append(row)}}
 section.querySelector('#reserve-add').onclick=()=>{const n=primary.value,k=tool.value;if(!links.has(n))links.set(n,new Set());links.get(n).add(k);display();status.textContent=n+' → '+k+' added to this design preview.'};
 section.querySelector('#reserve-simulate').onclick=()=>{const n=primary.value,b=mapping.get(n);status.textContent=b?'Preview only · '+n+' timed out → '+b+' resumes from the same saved checkpoint. Completed effects are not repeated; external writes remain gated.':'No standby assigned for '+n+'. The simulated run pauses safely.';};
 display();
};

window.mountCharacterHandoffs=(root)=>{
 const grid=root.querySelector('#agent-cards');if(!grid)return;
 for(const card of grid.children){const name=card.querySelector('h2')?.textContent;const badge=card.querySelector('.agent-badge');if(art[name]&&badge){badge.replaceChildren(character(name,66));badge.classList.add('character-badge');card.style.setProperty('--character',art[name].accent)}}
 const section=document.createElement('section');section.className='card character-mission';section.innerHTML='<div class="cardhead"><div><p class="overline">AGENT-TO-AGENT / ANIMATED DEMO</p><h2>Mission handoff choreography</h2></div><div class="handoff-controls"><button class="outline" id="handoff-reset">↺ Reset</button><button class="outline" id="handoff-play">▶ Six leads</button><button class="primary" id="handoff-full">▶ All eleven</button></div></div><div class="handoff-stage" role="group" aria-label="Animated eleven-agent handoff roster"></div><div class="handoff-caption"><span class="pill" id="handoff-step">READY</span><div><strong id="handoff-route">Wanda → Stark</strong><p id="handoff-message">Play the animation to follow a sample mission. Nothing is sent to real agents or accounts.</p></div></div><p class="muted">Illustrative handoffs only. Private character-inspired prototype; no official artwork.</p>';
 grid.before(section);const stage=section.querySelector('.handoff-stage'),slots=[];
 route.forEach((name,i)=>{const slot=document.createElement('div');slot.className='character-slot';slot.style.setProperty('--character',art[name].accent);const portrait=document.createElement('div');portrait.className='character-portrait';portrait.append(character(name,76));const label=document.createElement('b');label.textContent=name;const role=document.createElement('small');role.textContent=roles[i];const indicator=document.createElement('span');indicator.className='character-indicator';indicator.textContent=String(i+1).padStart(2,'0');slot.append(indicator,portrait,label,role);stage.append(slot);slots.push(slot)});
 // Draw links behind the portraits, following actual layout at all viewport widths.
 const ns='http://www.w3.org/2000/svg', network=document.createElementNS(ns,'svg');
 network.classList.add('handoff-network');network.setAttribute('aria-hidden','true');stage.prepend(network);
 const reserveSlots=[];
 for(let i=0;i<reserves.length;i++){const [n,primary,role]=reserves[i];const slot=document.createElement('div');slot.className='character-slot standby-slot';slot.style.setProperty('--character',art[n].accent);const portrait=document.createElement('div');portrait.className='character-portrait';portrait.append(character(n,76));const label=document.createElement('b');label.textContent=n;const detail=document.createElement('small');detail.textContent='STANDBY · '+primary.toUpperCase();const indicator=document.createElement('span');indicator.className='character-indicator';indicator.textContent='S'+(i+1);slot.append(indicator,portrait,label,detail);stage.append(slot);reserveSlots.push(slot)}
 const legend=document.createElement('div');legend.className='standby-legend';legend.innerHTML='<span>── Primary handoff</span><span>┄┄ Standby route</span><small>Backups run only when compatible and needed.</small>';stage.append(legend);
 const links=[];
 function svgPath(d,cls){const path=document.createElementNS(ns,'path');path.setAttribute('d',d);path.setAttribute('class',cls);network.append(path);return path}
 function redraw(){
  const b=stage.getBoundingClientRect();network.setAttribute('viewBox','0 0 '+b.width+' '+b.height);network.replaceChildren();links.length=0;
  const pts=slots.map(slot=>{const r=slot.querySelector('.character-portrait').getBoundingClientRect();return{x:r.left-b.left+r.width/2,y:r.top-b.top+r.height/2,w:r.width/2}});
  for(let i=0;i<pts.length-1;i++){const a=pts[i],z=pts[i+1];let d;if(Math.abs(a.y-z.y)<12){const x=a.x+a.w-1,y=z.x-z.w+1,m=(x+y)/2;d='M'+x+' '+a.y+' C'+m+' '+(a.y-27)+' '+m+' '+(z.y+27)+' '+y+' '+z.y;}else{const rail=b.width-10;d='M'+(a.x+a.w)+' '+a.y+' C'+rail+' '+a.y+' '+rail+' '+(z.y-38)+' '+rail+' '+(z.y-38)+' H'+z.x+' V'+(z.y-z.w);}
   svgPath(d,'handoff-track');links.push(svgPath(d,'handoff-signal'));
  }
  const a=pts[0],z=pts[pts.length-1],y=18;
  const d='M'+z.x+' '+(z.y-z.w)+' Q'+z.x+' '+y+' '+(z.x-20)+' '+y+' H'+(a.x+20)+' Q'+a.x+' '+y+' '+a.x+' '+(a.y-a.w);
  svgPath(d,'feedback-track');svgPath(d,'feedback-signal');
  for(let i=0;i<reserveSlots.length;i++){const r=reserveSlots[i].querySelector('.character-portrait').getBoundingClientRect(),p=pts[i],x=r.left-b.left+r.width/2,ty=r.top-b.top;const d='M'+p.x+' '+(p.y+p.w+35)+' C'+p.x+' '+(ty-13)+' '+x+' '+(ty-13)+' '+x+' '+ty;svgPath(d,'standby-track')}
  const t=document.createElementNS(ns,'text');t.setAttribute('x',b.width/2);t.setAttribute('y',y-6);t.setAttribute('text-anchor','middle');t.setAttribute('class','feedback-label');t.textContent='EVALUATION FEEDBACK LOOP';network.append(t);
 }
 const observer=new ResizeObserver(()=>{if(!stage.isConnected){observer.disconnect();return}redraw()});observer.observe(stage);requestAnimationFrame(redraw);
 // Distinct visual power effects for each illustrative agent handoff.
 const fx=document.createElementNS(ns,'svg');fx.classList.add('mission-fx');fx.setAttribute('aria-hidden','true');stage.append(fx);
 const fxColor={'Wanda':'#ff4e93','Stark':'#94eaff','Vision':'#fff097','Banner':'#91ff8c','Thor':'#c3eeff','Doctor Doom':'#9cf6a5','Doctor Strange':'#ffc579','Shuri':'#c2a5ff','Black Panther':'#c6adff','Spider-Man':'#ffafb5','Captain America':'#a1d8ff'};
 function usePower(name,a,b){if(reduced)return;const bounds=stage.getBoundingClientRect(),ax=a.left+a.width/2-bounds.left,ay=a.top+a.height/2-bounds.top,bx=b.left+b.width/2-bounds.left,by=b.top+b.height/2-bounds.top,mx=(ax+bx)/2,my=(ay+by)/2;fx.replaceChildren();fx.setAttribute('viewBox','0 0 '+bounds.width+' '+bounds.height);
  const dir=bx>=ax?1:-1,originX=ax+dir*(a.width*.43),originY=ay-a.height*.07;const color=fxColor[name]||'#a8faff',make=(tag,attrs,cls)=>{const e=document.createElementNS(ns,tag);for(const[k,v]of Object.entries(attrs))e.setAttribute(k,v);e.setAttribute('class',cls);fx.append(e);return e;};
  const ring=(x,y,r,delay=0)=>{const e=make('circle',{cx:x,cy:y,r,fill:'none',stroke:color,'stroke-width':2.5},'power-ring');e.style.animationDelay=delay+'ms';return e};
  const line=(d,w=3,cls='power-beam')=>make('path',{d,fill:'none',stroke:color,'stroke-width':w,'stroke-linecap':'round','stroke-linejoin':'round'},cls);
  if(name==='Wanda'){ring(ax,ay,20);ring(ax,ay,30,80);line('M'+originX+' '+originY+' Q'+mx+' '+(my-50)+' '+bx+' '+by,5,'power-magic');line('M'+originX+' '+originY+' Q'+mx+' '+(my+38)+' '+bx+' '+by,2,'power-magic');for(let i=0;i<12;i++){let ang=i*Math.PI/6;const e=make('circle',{cx:ax+35*Math.cos(ang),cy:ay+35*Math.sin(ang),r:2.5,fill:color},'power-spark');e.style.animationDelay=(i*38)+'ms';}}
  else if(name==='Stark'){line('M'+originX+' '+originY+' L'+bx+' '+by,7,'power-beam');line('M'+originX+' '+(originY-4)+' L'+bx+' '+(by-4),2,'power-beam');ring(originX,originY,13);}
  else if(name==='Vision'){line('M'+ax+' '+(ay-12)+' L'+bx+' '+(by-12)+' M'+ax+' '+ay+' L'+bx+' '+by+' M'+ax+' '+(ay+12)+' L'+bx+' '+(by+12),1.7,'power-scan');ring(bx,by,24,160);}
  else if(name==='Banner'){ring(ax,ay+23,16);ring(ax,ay+23,27,110);ring(ax,ay+23,36,210);line('M'+ax+' '+(ay+30)+' L'+(ax+17)+' '+(ay+21)+' L'+(ax+32)+' '+(ay+37)+' L'+mx+' '+(my+28)+' L'+(bx-14)+' '+(by+34)+' L'+bx+' '+(by+12),4,'power-smash');}
  else if(name==='Thor'){const dx=bx-ax,dy=by-ay;let d='M'+ax+' '+ay;for(let j=1;j<9;j++){const t=j/9;d+=' L'+(ax+dx*t)+' '+(ay+dy*t+(j%2?17:-17));}d+=' L'+bx+' '+by;line(d,5,'power-lightning');line('M'+mx+' '+(my-40)+' L'+(mx-9)+' '+(my-15)+' L'+(mx+2)+' '+(my-15)+' L'+(mx-10)+' '+(my+7),2.4,'power-lightning');ring(bx,by,35,150);}
  else if(name==='Doctor Doom'){ring(ax,ay,23);ring(ax,ay,36,120);const y=18;line('M'+ax+' '+(ay-30)+' Q'+ax+' '+y+' '+(ax-20)+' '+y+' H'+(bx+20)+' Q'+bx+' '+y+' '+bx+' '+(by-30),4,'power-doom');}
  else {ring(ax,ay,19);ring(ax,ay,30,100);line('M'+ax+' '+ay+' Q'+mx+' '+(my-26)+' '+bx+' '+by,3,'power-beam');}
  ring(bx,by,19,400);if(name==='Banner'){const portrait=slots[3].querySelector('.character-portrait');portrait.animate([{transform:'scale(1)'},{transform:'translateY(-12px) scale(1.20)',offset:.30},{transform:'translateY(3px) scale(1.08)',offset:.55},{transform:'translateY(-2px) scale(1.02)',offset:.72},{transform:'scale(1)'}],{duration:720,easing:'ease-out'});}
 }
 const traveler=document.createElement('div');traveler.className='character-traveler';traveler.hidden=true;stage.append(traveler);
 let generation=0,anim=null;const play=section.querySelector('#handoff-play'),full=section.querySelector('#handoff-full'),reset=section.querySelector('#handoff-reset'),step=section.querySelector('#handoff-step'),label=section.querySelector('#handoff-route'),message=section.querySelector('#handoff-message');
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;const delay=ms=>new Promise(r=>setTimeout(r,ms));
 function resetAll(){generation++;anim?.cancel();traveler.hidden=true;fx.replaceChildren();slots.forEach((slot,i)=>{const p=slot.querySelector('.character-portrait');p.replaceChildren(character(route[i],76));p.classList.remove('casting');});slots.forEach(s=>s.classList.remove('active','passed','receiving'));links.forEach(l=>l.classList.remove('lit','done'));network.classList.remove('complete');play.disabled=false;full.disabled=false;reserveSlots.forEach(s=>s.classList.remove('active','passed','receiving'));step.textContent='READY';label.textContent='Wanda → Stark';message.textContent='Play the animation to follow a sample mission. Nothing is sent to real agents or accounts.'}
 reset.onclick=resetAll;
 play.onclick=async()=>{
  resetAll();const g=generation;play.disabled=true;full.disabled=true;
  for(let i=0;i<messages.length;i++){
   if(g!==generation||!section.isConnected)return;
   const [from,to,body]=messages[i];slots.forEach(s=>s.classList.remove('active','receiving'));links[i]?.classList.add('lit');slots[i].classList.add('active');slots[i+1].classList.add('receiving');step.textContent='HANDOFF '+(i+1)+' / '+messages.length;label.textContent=from+' → '+to;message.textContent='“'+body+'”';
   const a=slots[i].querySelector('.character-portrait').getBoundingClientRect(),b=slots[i+1].querySelector('.character-portrait').getBoundingClientRect(),s=stage.getBoundingClientRect();
   traveler.replaceChildren(character(from,55));traveler.hidden=false;traveler.style.left=(a.left-s.left+a.width/2-27)+'px';traveler.style.top=(a.top-s.top+a.height/2-27)+'px';
   const dx=b.left-a.left+(b.width-a.width)/2,dy=b.top-a.top+(b.height-a.height)/2;const dir=dx>=0?1:-1;const sender=slots[i].querySelector('.character-portrait');if(!reduced){sender.replaceChildren(character(from,76,true,dir));sender.classList.add('casting');sender.style.setProperty('--cast-direction',dir);sender.animate([{transform:'perspective(600px) translateX(0) rotateY(0deg)'},{transform:'perspective(600px) translateX('+dir*11+'px) rotateY('+dir*-22+'deg) scale(1.08)',offset:.35},{transform:'perspective(600px) translateX('+dir*8+'px) rotateY('+dir*-16+'deg) scale(1.03)',offset:.75},{transform:'perspective(600px) translateX(0) rotateY(0deg)'}],{duration:1100,easing:'ease-in-out'});traveler.replaceChildren(character(from,55,true,dir));}usePower(from,a,b);
   if(!reduced){anim=traveler.animate([{transform:'perspective(620px) translate3d(0,0,0) rotateY(0deg) scale(1)',opacity:1},{transform:'perspective(620px) translate3d('+dx*.26+'px,'+(dy*.26-25)+'px,32px) rotateY(22deg) rotateZ(-5deg) scale(1.12)',opacity:1,offset:.3},{transform:'perspective(620px) translate3d('+dx*.72+'px,'+(dy*.72-34)+'px,46px) rotateY(-18deg) rotateZ(4deg) scale(1.13)',opacity:1,offset:.7},{transform:'perspective(620px) translate3d('+dx+'px,'+dy+'px,0) rotateY(0deg) scale(1)',opacity:1}],{duration:1100,easing:'cubic-bezier(.4,.05,.2,1)',fill:'forwards'});try{await anim.finished}catch{return}}
   if(g!==generation)return;traveler.hidden=true;sender.replaceChildren(character(from,76));sender.classList.remove('casting');links[i]?.classList.remove('lit');links[i]?.classList.add('done');slots[i].classList.remove('active');slots[i].classList.add('passed');slots[i+1].classList.remove('receiving');slots[i+1].classList.add('active');if(!reduced){slots[i+1].querySelector('.character-portrait').animate([{transform:'perspective(500px) scale(1) rotateY(0deg)'},{transform:'perspective(500px) scale(1.13) rotateY(-12deg)',offset:.35},{transform:'perspective(500px) scale(1) rotateY(0deg)'}],{duration:460,easing:'ease-out'})}await delay(reduced?200:850);
  }
  if(g===generation&&section.isConnected){network.classList.add('complete');if(!reduced){const doom=slots[5].querySelector('.character-portrait');doom.replaceChildren(character('Doctor Doom',76,true,-1));doom.classList.add('casting');doom.animate([{transform:'translateX(0)'},{transform:'perspective(600px) translateX(-11px) rotateY(22deg) scale(1.07)',offset:.45},{transform:'translateX(0)'}],{duration:1000,easing:'ease-out'});setTimeout(()=>{if(g===generation&&section.isConnected){doom.replaceChildren(character('Doctor Doom',76));doom.classList.remove('casting')}},1000);}usePower('Doctor Doom',slots[5].querySelector('.character-portrait').getBoundingClientRect(),slots[0].querySelector('.character-portrait').getBoundingClientRect());slots[5].classList.remove('active');slots[5].classList.add('passed');step.textContent='REVIEW COMPLETE';label.textContent='Doctor Doom · Adversarial evaluation';message.textContent='“Flag unsupported claims and unsafe tool calls. Keep the proposed action pending a verified human decision.”';play.disabled=false;full.disabled=false;}
 };
 full.onclick=async()=>{
  resetAll();const g=generation;play.disabled=true;full.disabled=true;
  const chain=[];for(let i=0;i<5;i++){chain.push({name:route[i],slot:slots[i]},{name:reserves[i][0],slot:reserveSlots[i]});}chain.push({name:route[5],slot:slots[5]});
  const task=['Delegate intake and validate the saved checkpoint','Route the verified request to the analyst','Review and validate the work package','Pass the grounded summary to evidence verification','Cross-check sources and uncertainty','Deliver the verified context for recovery','Check recovery eligibility and reconcile state','Hand the recovered task to policy review','Cross-check permissions and proposed action','Review the final evidence for red-team evaluation'];
  for(let i=0;i<chain.length-1;i++){
   if(g!==generation||!section.isConnected)return;const a0=chain[i],b0=chain[i+1];[...slots,...reserveSlots].forEach(s=>s.classList.remove('active','receiving'));a0.slot.classList.add('active');b0.slot.classList.add('receiving');step.textContent='FULL TEAM '+(i+1)+' / 10';label.textContent=a0.name+' → '+b0.name;message.textContent=task[i]+'. Illustrative collaboration only.';
   const a=a0.slot.querySelector('.character-portrait').getBoundingClientRect(),b=b0.slot.querySelector('.character-portrait').getBoundingClientRect(),r=stage.getBoundingClientRect();const dx=b.left-a.left+(b.width-a.width)/2,dy=b.top-a.top+(b.height-a.height)/2;
   traveler.replaceChildren(character(a0.name,55));traveler.hidden=false;traveler.style.left=(a.left-r.left+a.width/2-27)+'px';traveler.style.top=(a.top-r.top+a.height/2-27)+'px';
   usePower(a0.name,a,b);if(!reduced){anim=traveler.animate([{transform:'perspective(620px) translate3d(0,0,0) scale(1)'},{transform:'perspective(620px) translate3d('+dx*.5+'px,'+(dy*.5-16)+'px,36px) rotateY(-20deg) scale(1.1)',offset:.5},{transform:'perspective(620px) translate3d('+dx+'px,'+dy+'px,0) scale(1)'}],{duration:800,easing:'ease-in-out',fill:'forwards'});try{await anim.finished}catch{return}}
   if(g!==generation)return;traveler.hidden=true;a0.slot.classList.remove('active');a0.slot.classList.add('passed');b0.slot.classList.remove('receiving');b0.slot.classList.add('active');await delay(reduced?150:330);
  }
  if(g===generation&&section.isConnected){chain.at(-1).slot.classList.remove('active');chain.at(-1).slot.classList.add('passed');network.classList.add('complete');step.textContent='11 / 11 COMPLETE';label.textContent='Doctor Doom · Full-team evaluation';message.textContent='All eleven agents participated in this visual collaboration demo; no real model or external effect ran.';play.disabled=false;full.disabled=false;}
 };

};
})();

// END APPROVED CHARACTER UI
const $=id=>document.getElementById(id), el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
function add(parent,tag,text,cls){const n=el(tag,text,cls);parent.append(n);return n}
const content=$('content');let state={graph:[],runs:[],policy:'v1'},draft=[],view=['ops','connections','admin','settings','builder','monitor','studio','runs','agents','agentbuilder','mail','mcp','bench','improve','architecture'].includes(location.hash.slice(1))?location.hash.slice(1):'home',selected=null,loading=false,dirty=false;
const title=(t,s)=>{add(content,'h1',t,'title');add(content,'p',s,'subtitle')};const panel=(parent,name,body)=>{const p=add(parent,'section',undefined,'panel');add(p,'h2',name);if(body)add(p,'p',body);return p};
const button=(p,label,fn,cls)=>{const b=add(p,'button',label,cls);b.type='button';b.onclick=async()=>{try{$('error').textContent='';await fn()}catch(e){$('error').textContent=e.message||String(e)}};return b};
const select=(p,entries)=>{const s=add(p,'select');for(const [v,label]of entries){let o=add(s,'option',label);o.value=v}return s};
async function api(path,method='GET',value){const r=await fetch(path,{method,...(method==='POST'?{headers:{'Content-Type':'application/json'},body:JSON.stringify(value??{})}:{})});const v=await r.json();if(r.status===401&&principal?.managed){location.reload();throw Error('Session ended')}if(!r.ok)throw Error(v.error||'Request failed');return v}
async function refresh(renderNow=true){state=await api('/api/state');$('health').textContent='RelayForge 1.3 · '+state.policy;if(!dirty)draft=structuredClone(state.graph);if(renderNow)render()}
function stats(parent,arr){const g=add(parent,'div',undefined,'statgrid');for(const [k,v]of arr){const d=add(g,'div',undefined,'metric');add(d,'label',k);add(d,'strong',String(v));}}
function table(parent,heads,rows){const w=add(parent,'div',undefined,'table-wrap'),t=add(w,'table'),h=add(add(t,'thead'),'tr');heads.forEach(x=>add(h,'th',x));const b=add(t,'tbody');for(const row of rows){const r=add(b,'tr');row.forEach(c=>add(r,'td',String(c)))}}
function inspect(parent,r){if(!r){add(parent,'p','Choose a run to view its evidence and checkpoints.');return}add(parent,'strong',r.status.replace('_',' '),r.status);add(parent,'p',r.effects.length+' simulated effects recorded; policy '+r.policy);for(const v of r.events){const row=add(parent,'div',undefined,'row'),a=add(row,'div');add(a,'strong',v.agent);add(a,'div',v.kind+' · '+(v.attempt??'operator'),'code '+v.kind);const b=add(row,'div');add(b,'strong',v.message);if(v.source)add(b,'p','Evidence: '+v.source,'muted');if(v.packet||v.response||v.idempotencyKey)add(b,'pre',JSON.stringify(v.packet||v.response||{idempotencyKey:v.idempotencyKey},null,2));}if(r.status==='failed'&&r.scenario==='configuration'&&!r.repaired)button(parent,'Approve simulated repair',async()=>{await api('/api/run/'+r.id+'/repair','POST',{});await refresh()},'primary');}
function history(parent){const grid=add(parent,'div',undefined,'grid'),l=panel(grid,'Execution history'),d=panel(grid,'Decision trace');if(!state.runs.length)add(l,'p','No runs yet.');for(const r of state.runs){const b=button(l,'#'+r.id.slice(0,8)+' · '+r.scenario+' · '+r.status,()=>{selected=r.id;render()},'run '+(selected===r.id?'sel':''));}inspect(d,state.runs.find(x=>x.id===selected)||state.runs[0]);}
const nodeMeta={
 trigger:['↯','Trigger','Starts a fictional admissions recovery run.','#a7f3d0'],
 inference:['✳','Inference','Classifies the incident using the active deterministic policy.','#b8a5ff'],
 ground:['◇','Evidence','Checks a known runbook or abstains when evidence is missing.','#79d9ef'],
 handoff:['⇄','Agent relay','Passes a typed message between local agent roles.','#f1adff'],
 mcp:['⌘','Tool call','Calls the read-only mock MCP runbook tool.','#8fbaff'],
 approval:['✓','Policy gate','Blocks unsupported actions before effects are recorded.','#ffd08a'],
 effect:['◎','Checkpoint','Records the simulated effect once using an idempotency key.','#6de3b6']
};
let activeNode=null, scenarioChoice='timeout', graphObserver=null;
function drawEdges(graph,edges){
 const box=graph.getBoundingClientRect();
 const nodes=[...graph.querySelectorAll('.node')];
 edges.replaceChildren();
 edges.setAttribute('viewBox',`0 0 ${box.width} ${box.height}`);
 const ns='http://www.w3.org/2000/svg';
 for(let i=0;i<nodes.length-1;i++){
  const a=nodes[i].getBoundingClientRect(),b=nodes[i+1].getBoundingClientRect();
  const same=Math.abs(a.top-b.top)<8,forward=b.left>a.left;
  const x1=(same?(forward?a.right:a.left):a.left+a.width/2)-box.left;
  const y1=(same?a.top+a.height/2:a.bottom)-box.top;
  const x2=(same?(forward?b.left:b.right):b.left+b.width/2)-box.left;
  const y2=(same?b.top+b.height/2:b.top)-box.top;
  const path=document.createElementNS(ns,'path');
  const d=same?`M ${x1} ${y1} H ${x2}`:`M ${x1} ${y1} V ${(y1+y2)/2} H ${x2} V ${y2}`;
  path.setAttribute('d',d);path.setAttribute('class','edge');edges.append(path);
  const signal=path.cloneNode();signal.setAttribute('class','edge-signal');edges.append(signal);
 }
}
function studio(){
 title('Workflow studio','Build, inspect and recover reliable agent workflows.');
 const top=add(content,'div',undefined,'studio-summary');
 const info=add(top,'div');add(info,'span','SCHOOL ADMISSIONS  /  WORKFLOW 01','eyebrow');add(info,'h2','Admissions recovery');add(info,'p','A safe, replayable pipeline with evidence checks and operator control.');
 const status=add(top,'div',undefined,'workflow-state');add(status,'span',dirty?'Unsaved edits':'Saved workflow',dirty?'tag':'badge');add(status,'span',draft.length+' nodes · Local simulation','muted');
 const layout=add(content,'div',undefined,'studio-layout');
 const canvas=add(layout,'section',undefined,'canvas-panel');const bar=add(canvas,'div',undefined,'canvas-toolbar');
 const group=add(bar,'div',undefined,'canvas-label');add(group,'span','◉','canvas-online');add(group,'strong','Execution graph');add(group,'span','LINEAR','tag');
 const tools=add(bar,'div',undefined,'controls');const picker=select(tools,Object.entries(TYPES).filter(([k])=>k!=='trigger').map(([k,v])=>[k,v.name]));picker.setAttribute('aria-label','Node type');
 const plus=button(tools,'+ Add',()=>{dirty=true;const id=crypto.randomUUID();draft.push({id,type:picker.value});activeNode=id;render()});plus.disabled=draft.length>=20;
 const graph=add(canvas,'div',undefined,'graph');const ns='http://www.w3.org/2000/svg';const edges=document.createElementNS(ns,'svg');edges.classList.add('edges');edges.setAttribute('aria-hidden','true');graph.append(edges);
 if(!draft.some(n=>n.id===activeNode))activeNode=draft[0]?.id;
 draft.forEach((n,i)=>{
  const m=nodeMeta[n.type]||['?','Unknown','Unknown node','#aaa'];
  const d=add(graph,'div',undefined,'node'+(activeNode===n.id?' node-selected':''));
  d.style.setProperty('--node-accent',m[3]);d.style.gridColumn=String(Math.floor(i/3)%2?3-i%3:1+i%3);d.style.gridRow=String(Math.floor(i/3)+1);
  const head=add(d,'div',undefined,'node-head');add(head,'span',m[0],'node-icon');add(head,'span',String(i+1).padStart(2,'0'),'node-number');
  const pick=button(d,TYPES[n.type]?.name||n.type,()=>{activeNode=n.id;render()},'node-select');pick.setAttribute('aria-pressed',String(activeNode===n.id));add(d,'small',m[1]+' · '+TYPES[n.type]?.agent);
  add(d,'span',undefined,'port');
 });
 graphObserver?.disconnect();graphObserver=new ResizeObserver(()=>drawEdges(graph,edges));graphObserver.observe(graph);requestAnimationFrame(()=>drawEdges(graph,edges));
 const bottom=add(canvas,'div',undefined,'canvas-footer');add(bottom,'span','Animated edges show execution order, not live traffic.','muted');button(bottom,'Save workflow',async()=>{await api('/api/graph','POST',{graph:draft});dirty=false;await refresh()},'primary');
 const inspector=add(layout,'section',undefined,'inspector');add(inspector,'div','NODE INSPECTOR','eyebrow');
 const index=draft.findIndex(n=>n.id===activeNode),current=draft[index];
 if(current){
  const m=nodeMeta[current.type];const icon=add(inspector,'div',m[0],'inspector-icon');icon.style.setProperty('--node-accent',m[3]);
  add(inspector,'h2',TYPES[current.type].name);add(inspector,'p',m[2],'muted');
  const detail=add(inspector,'div',undefined,'inspector-detail');for(const [k,v]of [['Step',String(index+1).padStart(2,'0')],['Agent',TYPES[current.type].agent],['Type',m[1]]]){const line=add(detail,'div');add(line,'span',k);add(line,'strong',v)}
  const edit=add(inspector,'div',undefined,'controls');for(const [label,offset]of [['↑ Move up',-1],['↓ Move down',1]]){const b=button(edit,label,()=>{dirty=true;[draft[index],draft[index+offset]]=[draft[index+offset],draft[index]];render()});b.disabled=index===0||index+offset<=0||index+offset>=draft.length}
  const rm=button(inspector,'Remove node',()=>{dirty=true;draft.splice(index,1);activeNode=draft[Math.max(0,index-1)]?.id;render()},'danger');rm.disabled=index===0||draft.length<=2;
 }
 const run=add(inspector,'div',undefined,'run-box');add(run,'div','SIMULATE AN INCIDENT','eyebrow');const scenario=select(run,[['timeout','Timeout · auto retry'],['configuration','Config error · repair'],['normal','Successful run']]);scenario.value=scenarioChoice;scenario.onchange=()=>scenarioChoice=scenario.value;scenario.setAttribute('aria-label','Incident scenario');
 const runButton=button(run,'▶  Run saved workflow',async()=>{const x=await api('/api/run','POST',{scenario:scenario.value});selected=x.id;view='runs';await refresh()},'primary');runButton.disabled=dirty;add(run,'p',dirty?'Save changes before running.':'No external data or side effects.','muted');
 stats(content,[['Recorded runs',state.runs.length],['Succeeded',state.runs.filter(r=>r.status==='succeeded').length],['Recovered',state.runs.filter(r=>r.status==='succeeded'&&r.events.some(e=>['retry','repaired'].includes(e.kind))).length],['Active policy',state.policy]]);
 history(content)
}
async function agents(){
 title('Agent roster','Actual runtime roles and an illustrated eleven-agent collaboration preview.');

 const band=add(content,'section',undefined,'agent-hero panel');const info=add(band,'div');add(info,'span','COMMAND NETWORK / ACTUAL ROLES + DESIGN PREVIEW','eyebrow');add(info,'h2','One mission. Six leads, five reserves.');add(info,'p','Agent portraits are display aliases. AI workflow nodes now support primary/reserve routing across compatible workers. The choreography remains an illustrative playback; actual failover appears in execution history.');
 const badges=add(band,'div',undefined,'agent-hero-metrics');for(const [k,v] of [['Illustrated roles','11'],['Local runtime roles','5'],['Recorded runs',state.runs.length]]){const d=add(badges,'div');add(d,'strong',String(v));add(d,'small',k);}
 const wrap=add(content,'div',undefined,'command-agent-zone');const grid=add(wrap,'div',undefined,'agents-grid');grid.id='agent-cards';
 const roles=[['Wanda','Orchestrator','Schedules graph nodes and routes messages.','Local runtime role'],['Stark','Analyst','Classifies incident evidence using the active deterministic policy.','Local runtime role'],['Vision','Verifier','Checks runbook provenance and abstains for unsupported input.','Local runtime role'],['Banner','Recovery agent','Calls the read-only local mock tool; records simulated effects.','Local runtime role'],['Thor','Policy gate','Blocks ungrounded operations and enforces approval boundaries.','Local runtime role'],['Doctor Doom','Adversarial evaluation','Illustrative red-team role for unsupported claims and regressions.','Design concept']];
 for(const [name,role,desc,status] of roles){const card=add(grid,'section',undefined,'card agent-card');add(card,'div',name[0],'agent-badge');add(card,'h2',name);add(card,'span',role,'role');add(card,'p',desc);add(card,'span',status,'tag');}
 window.mountCharacterHandoffs(wrap);window.mountReserveAgents(wrap);
 const p=panel(content,'Actual agent message trace','Recorded typed packets from the local execution engine, not the animated design.');const messages=state.runs.flatMap(r=>r.events.filter(e=>e.packet).map(e=>e.packet)).slice(0,10);add(p,'pre',JSON.stringify(messages.length?messages:{message:'No agent handoffs recorded yet'},null,2));
 const live=panel(content,'Recorded primary / reserve routing','Actual agent job claims and completion events. A backup must use a different compatible worker.');const dag=await api('/api/dag');if(!live.isConnected)return;const traces=dag.runs.flatMap(r=>r.events.filter(e=>e.agent).map(e=>[r.id.slice(0,8),e.agent,e.worker||'—',e.kind,e.message])).slice(0,40);if(traces.length)table(live,['Run','Agent','Worker','Event','Details'],traces);else add(live,'p','No named agent jobs recorded yet. Select an AI Agent node in Mission Control and execute a saved workflow.');
}
async function mountInboxTriage(parent){
 const p=panel(parent,'Inbox intelligence · first milestone','Analyze a supplied conversation. No Gmail inbox is read, no mail is sent, and no labels are changed. The existing Gmail send-only grant stays unchanged.');
 const grid=add(p,'div',undefined,'mail-live-flow');
 for(const [k,v,d] of [['01 / CONTEXT','Thread understanding','Latest message plus prior conversation'],['02 / CLASSIFY','Classification','Category, intent and sentiment'],['03 / EXTRACT','Entity extraction','Source-grounded names, emails, dates, amounts, references'],['04 / SCORE','Priority 0–100','Deadline, impact and frustration'],['05 / ROUTE','Department','Local queue or security quarantine']]){
  const c=add(grid,'div',undefined,'mail-live-step');add(c,'span',k,'eyebrow');add(c,'strong',v);add(c,'small',d);
 }
 const form=add(p,'div',undefined,'controls');
 const label=(name,value)=>{const l=add(form,'label',name);const i=add(l,'input');i.value=value;return i;};
 const id=label('Message ID','manual-'+Date.now()),sender=label('Sender','customer@example.invalid'),subject=label('Subject','Payment issue');
 const fields=add(p,'div',undefined,'grid');const h=add(fields,'label','Earlier conversation (optional)');const history=add(h,'textarea');history.rows=4;history.value='Earlier response: We are checking your payment issue.';
 const l=add(fields,'label','Latest inbound email');const body=add(l,'textarea');body.rows=4;body.value='I contacted you three times. Nobody resolved my payment issue. I need this fixed today.';
 const model=add(p,'label');const check=add(model,'input');check.type='checkbox';add(model,'span',' Use local Apple Intelligence with strict validated output (optional)');
 const out=add(p,'div');const controls=add(p,'div',undefined,'controls');
 button(controls,'Analyze supplied thread',async()=>{
  out.replaceChildren();add(out,'p','Analyzing…');
  const messages=[];if(history.value.trim())messages.push({id:id.value+'-history',at:1,direction:'outbound',from:'support@example.invalid',subject:'Prior conversation',body:history.value});
  messages.push({id:id.value,at:2,direction:'inbound',from:sender.value,subject:subject.value,body:body.value});
  const r=await api('/api/inbox-triage/analyze','POST',{thread:{id:'thread-'+id.value,messages},useModel:check.checked});
  out.replaceChildren();if(r.conflict){add(out,'p','Conflicting message ID held; choose a new ID for genuinely new content.');return;}
  const x=r.result;stats(out,[['Priority',x.priority+'/100'],['Department',x.department],['Category',x.category],['Status',x.status]]);
  add(out,'p',(r.duplicate?'Duplicate event: existing decision reused. ':'')+x.source+' · '+x.intent+' · '+x.sentiment+' · '+x.historyCount+' earlier messages');
  add(out,'pre',JSON.stringify({reasons:x.reasons,entities:x.entities,latestEntities:x.latestEntities,security:x.security,modelStatus:x.modelStatus},null,2));
  await refreshQueue();
 },'primary');
 button(controls,'Run 100 synthetic cases',async()=>{
  out.replaceChildren();add(out,'p','Running synthetic benchmark…');const r=await api('/api/inbox-triage/benchmark','POST',{});
  out.replaceChildren();stats(out,[['Synthetic cases',r.total],['Passed',r.passed],['Failed',r.total-r.passed],['Live inbox','Not accessed']]);
  table(out,['Case','Category','Route','Priority','Outcome'],r.results.map(x=>[x.id,x.category,x.department,x.priority,x.passed?'Pass':'Fail']));
 });
 const q=panel(parent,'Local triage queue','Only derived classifications are stored. Email bodies are not retained by this module.');
 async function refreshQueue(){const r=await api('/api/inbox-triage');if(!q.isConnected)return;q.replaceChildren();add(q,'h2','Local triage queue');if(!r.results.length)add(q,'p','No supplied threads analyzed yet.');else table(q,['Message','Category','Department','Priority','Status'],r.results.map(x=>[x.messageId,x.category,x.department,x.priority,x.status]));}
 await refreshQueue();
}
// Human approval is an actual LangGraph interrupt plus the existing durable outbox review.
async function mountLiveMailFlow(parent){
 const card=panel(parent,'Gmail automation · live','Actual Gmail pilot state · no automatic external writes');
 const label=add(card,'p','Loading current automation status…','muted');label.setAttribute('role','status');
 const flow=add(card,'div',undefined,'mail-live-flow');
 const nodes=[['01 / INPUT','Gmail intake'],['02 / INTELLIGENCE','AI analysis & routing'],['03 / HUMAN','Human authorization'],['04 / OUTPUT','Gmail send']].map(([k,v])=>{const n=add(flow,'div',undefined,'mail-live-step');add(n,'span',k,'eyebrow');add(n,'strong',v);return add(n,'small','Waiting for status');});
 const details=add(card,'p','');
 button(card,'Open live mail queue',()=>goView('mail'),'primary');
 let busy=false;async function update(){if(busy||!card.isConnected)return;busy=true;try{
  const base=await api('/api/mail/summary','POST',{source:'synthetic'});
  if(!card.isConnected)return;
  if(!base.pilot){label.textContent='Gmail pilot not connected';return;}
  const s=await api('/api/mail/summary','POST',{source:'gmail'});if(!card.isConnected)return;
  const count=(...states)=>s.items.filter(r=>states.includes(r.status)).length;
  label.textContent=s.blocked?'⚠ Intake paused · review required':s.polling?'● Reading authorized pilot label':s.pollingEnabled?'● Automatic intake enabled · scoped pilot':'○ Manual intake · scoped pilot';
  nodes[0].textContent=s.lastSyncAt?'Last sync '+new Date(s.lastSyncAt).toLocaleTimeString():'No successful sync yet';
  nodes[1].textContent=s.total+' processed · '+count('quarantined')+' quarantined';
  nodes[2].textContent=count('review')+' drafts awaiting review · '+count('manual_review','dead_letter')+' need human review · '+count('terminal_review')+' awaiting final authorization';
  nodes[3].textContent=s.live?'Blocked until human approves exact message':'Live reply staging disabled';
  details.textContent='No automatic send. Each approved draft still requires a separate terminal authorization. '+s.errors+' errors in the last 24h.';
 }catch{if(card.isConnected)label.textContent='Live status unavailable · open Mail operations to check';}finally{busy=false;}}
 await update();const timer=setInterval(()=>{if(!card.isConnected){clearInterval(timer);return;}update()},5000);
}
async function mailOps(){
 title('Mail operations','Configure and inspect approval-gated Gmail delivery through the actual workflow builder.');
 if(principal.role==='owner'){await mountLiveMailFlow(content);await mountMail(content,api);await mountInboxTriage(content);}
 const hero=panel(content,'Correspondence command','Gmail intake runs through the dedicated pilot queue above. Real sends require explicit human authorization.');
 const flow=add(hero,'div',undefined,'mail-live-flow');
 for(const [k,v,d] of [['01 / INPUT','Trigger','Existing manual/webhook event'],['02 / MODEL','Agent / summary','Configure supported processing nodes'],['03 / REVIEW','Human approval','Exact proposed write must be reviewed'],['04 / DELIVERY','Send Gmail','Connector required · explicit approval']]){const card=add(flow,'div',undefined,'mail-live-step');add(card,'span',k,'eyebrow');add(card,'strong',v);add(card,'small',d);}
 const toolbar=add(hero,'div',undefined,'controls');button(toolbar,'Open workflow builder',()=>{view='builder';window.history.replaceState(null,'',location.pathname);return render()},'primary');
 if(principal.role==='owner')mountConnections(content);
 const status=panel(content,'Mail connector status','Loading actual connection details…');const endpoint=await api('/api/dag');if(!status.isConnected)return;status.replaceChildren();add(status,'h2','Mail connector status');
 const connected=(endpoint.connections||[]).includes('gmail');stats(status,[['Gmail connection',connected?'Linked':'Not linked'],['Gmail nodes',endpoint.graph.nodes.filter(n=>n.type==='gmail').length],['Published workflow',endpoint.published?'v'+endpoint.published:'Not published'],['Workflow version','v'+endpoint.version]]);
 add(status,'p',connected?'The account has a stored provider connection. Each live delivery still requires explicit human review.':'Gmail is not linked. Configure the OAuth client using the setup guide, then connect through the existing builder setup. Nothing will be sent here.');
 const runs=(endpoint.runs||[]).filter(r=>r.graph?.nodes?.some(n=>n.type==='gmail'));const records=panel(content,'Mail workflow executions','Actual run state; no email content is displayed on this overview.');
 if(!runs.length)add(records,'p','No Gmail workflow executions recorded.');else table(records,['Run','Status','Gmail node status'],runs.slice(0,15).map(r=>[String(r.id).slice(0,8),r.status,r.graph.nodes.filter(n=>n.type==='gmail').map(n=>{const s=r.steps?.[n.id];return s?.status==='succeeded'?(s.delivery?.status==='bounced'?'bounced · '+s.delivery.code:'accepted · delivery unverified'):s?.status||'pending'}).join(', ')]));
 const setup=panel(content,'Safe delivery process','Open the builder, select Send Gmail, configure the exact proposed message, save your workflow and review its pending delivery. No external action is executed by this screen.');
 add(setup,'p','Use the existing operator review flow. Never infer authorization from a character animation.');
}
function mcps(){title('MCP registry','Read-only JSON-RPC contract demonstration; remote MCP hosts and authentication are not connected.');const p=panel(content,'Runbook lookup / local tool');const c=add(p,'div',undefined,'controls');const output=add(p,'pre','Choose a call to inspect its JSON response.');button(c,'Discover tools',async()=>{output.textContent=JSON.stringify(await api('/api/mcp','POST',{jsonrpc:'2.0',id:1,method:'tools/list'}),null,2)},'primary');const s=select(c,Object.keys(EVIDENCE).map(k=>[k,k]));button(c,'Call read-only tool',async()=>{output.textContent=JSON.stringify(await api('/api/mcp','POST',{jsonrpc:'2.0',id:2,method:'tools/call',params:{name:'lookup_runbook',arguments:{code:s.value}}}),null,2)});button(c,'Test unauthorized tool',async()=>{output.textContent=JSON.stringify(await api('/api/mcp','POST',{jsonrpc:'2.0',id:3,method:'tools/call',params:{name:'shell'}}),null,2)});}
async function bench(){title('Benchmark lab','Actual calculations on a fixed synthetic evaluation set, not production model accuracy.');const p=panel(content,'Policy comparison');const x=await api('/api/benchmark');stats(p,[['Baseline',x.baseline.passed+' / '+x.baseline.total],['Candidate',x.candidate.passed+' / '+x.candidate.total],['Unsupported claims',x.candidate.unsupportedClaims],['Elapsed (local)',x.candidate.elapsedMs.toFixed(3)+' ms']]);table(p,['Input','Expected','Baseline','Candidate'],x.candidate.rows.map((r,i)=>[r.input,r.expected,x.baseline.rows[i].actual,r.actual]));const q=panel(content,'Grounded inference','Try an incident phrase. Unknown inputs abstain instead of inventing evidence.');const t=add(q,'input');t.type='text';t.placeholder='e.g. temporary timeout';t.value='rate limit';const out=add(q,'pre','Ready');button(q,'Run inference',async()=>{out.textContent=JSON.stringify(await api('/api/infer','POST',{text:t.value}),null,2)},'primary');}
async function improve(){
 title('Improvement lab','Controlled, versioned policy learning with a development set and a reserved evaluation set. No autonomous source-code modification or model retraining.');
 if(principal.role==='owner')await mountMail(content,api,true);
 const p=panel(content,'Controlled RSI / versioned policy');const r=await api('/api/improvement');if(!p.isConnected)return;
 const c=r.candidate;stats(p,[['Active revision',r.active.id],['Held-out score',r.baseline.passed+'/'+r.baseline.total],['Next candidate',c?.id||'Converged'],['Regression gate',c?(c.eligible?'Pass':'Blocked'):'No improvement']]);
 add(p,'p',c?'Candidate: '+c.rule+' · proposed from development evidence; held-out score '+c.holdout.passed+'/'+c.holdout.total+'. Every promotion requires explicit approval.':'No remaining bounded candidate improves the fixed test set. The engine stops rather than weakening its acceptance criteria.');
 if(c){table(p,['Held-out input','Expected','Active','Candidate'],c.holdout.rows.map((x,i)=>[x.input,x.expected,r.baseline.rows[i].actual,x.actual]));const approve=button(p,'Approve '+c.id,async()=>{await api('/api/improvement/promote','POST',{token:c.token,approve:true});await refresh(false);return render()},'primary');approve.disabled=!c.eligible;}
 const history=panel(content,'Revision ledger','Saved immutable revisions; existing runs retain their policy snapshot.');table(history,['Revision','Rules','Parent'],r.versions.map(v=>[v.id+(v.id===r.active.id?' · ACTIVE':''),v.rules.join(', ')||'Built-in',v.parent||'—']));
 if(r.active.parent)button(history,'Rollback to '+r.active.parent,async()=>{await api('/api/improvement/rollback','POST',{target:r.active.parent,approve:true});await refresh(false);return render()});
 if(r.audit.length)table(history,['Action','From','To','Time'],r.audit.slice(-10).map(e=>[e.action,e.from,e.to,new Date(e.at).toLocaleString()]));
 const d=panel(content,'Knowledge distillation experiment','A small logistic student learns from ten synthetic soft labels, with seven separate held-out examples. This is an educational experiment, not an LLM distillation pipeline.');button(d,'Train and evaluate student',async()=>{const result=await api('/api/distill');const output=add(d,'div');stats(output,[['Training labels',result.training],['Holdout examples',result.validation],['Holdout accuracy',(100*result.accuracy).toFixed(0)+'%'],['Model weights',result.weights.length]]);table(output,['Input','Target','Predicted','Probability'],result.rows.map(x=>[x.input,x.target,x.predicted,x.probability.toFixed(3)]));},'primary');}
function architecture(){title('Architecture','Web-first, modular and locally runnable. Green denotes implemented demo capabilities, not a release guarantee.');let p=panel(content,'System boundaries');const rows=[['Browser UI','Editable linear graph, run inspector, research dashboard'],['Node.js HTTP API','Validated workflow and agent endpoints, loopback only'],['SQLite execution store','Durable graph, policy, run checkpoints and audit history'],['Worker','Bounded retries, explicit repair and idempotent simulated effects'],['Agent runtime','Typed internal events, deterministic inference, evidence checks'],['Research lab','Synthetic benchmark, guarded policy promotion, small student model']];for(const [a,b]of rows){let row=add(p,'div',undefined,'row');add(row,'strong',a,'ok');add(row,'span',b)}let q=panel(content,'Production gates / planned');for(const x of ['General DAG editor and scheduling','PostgreSQL and Redis queue; worker leasing and recovery','Authentication, role-based permissions, tenant isolation and secrets vault','Actual model providers, RAG retrieval and external MCP connections','Agent-to-agent interoperability, identity and transport','Real training datasets and model evaluation; no autonomous privileged self-modification','Deployment, security review, observability and resilience tests'])add(q,'p',x,'muted');}
function goView(destination){
 view=destination;
 window.history.replaceState(null,'',destination==='home'?location.pathname:'#'+destination);
 return render();
}
function launchHome(){
 const page=add(content,'section',undefined,'rf-launch');
 const head=add(page,'header',undefined,'rf-launch-top');
 const wordmark=add(head,'div',undefined,'rf-launch-brand');add(wordmark,'span','RF','rf-launch-logo');const words=add(wordmark,'div');add(words,'strong','RelayForge');add(words,'small','WORKFLOW AUTOMATION STUDIO');
 const tools=add(head,'div',undefined,'rf-header-tools');
 const pulse=add(tools,'span','Checking instance…','rf-launch-status');
 const themeButton=add(tools,'button',undefined,'rf-theme-toggle');themeButton.type='button';themeButton.setAttribute('data-theme-toggle','');applyTheme(theme);
 const hero=add(page,'div',undefined,'rf-launch-hero');add(hero,'p','LOCAL WORKSPACE','rf-launch-kicker');add(hero,'h1','Build a workflow.');add(hero,'p','Connect an event to the tools and people that act on it. Every external write has an approval record.');
 const canvas=add(page,'div',undefined,'rf-launch-grid');
 const card=add(canvas,'section',undefined,'rf-launch-card');add(card,'p','01 / CONNECT TO INSTANCE','rf-launch-kicker');add(card,'h2','Open your workspace');add(card,'p','Choose your running RelayForge instance to open Mission Control.','rf-launch-muted');
 const form=add(card,'form');const label=add(form,'label','Instance name');label.htmlFor='rf-instance-name';
 const row=add(form,'div',undefined,'rf-instance-input');add(row,'span','RF','rf-input-icon');const input=add(row,'input');input.id='rf-instance-name';input.value='relayforge';input.autocomplete='off';input.spellcheck=false;input.maxLength=48;input.required=true;add(row,'span','LOCAL','rf-instance-suffix');
 add(form,'p','Local instance: '+location.host+'. Cloud hosting is not connected.','rf-launch-muted');
 const message=add(form,'p','','rf-launch-validation');message.setAttribute('role','status');
 const open=add(form,'button','Open instance  →','primary rf-open-instance');open.type='submit';
 form.onsubmit=e=>{e.preventDefault();const name=input.value.trim().toLowerCase();if(!['relayforge','local',location.host.toLowerCase()].includes(name)){message.textContent='Instance not registered. Use relayforge to open your local workspace.';return;}goView('builder').catch(err=>message.textContent=err.message);};
 const edge=add(canvas,'div',undefined,'rf-launch-connector');edge.setAttribute('aria-hidden','true');add(edge,'span');
 const instance=add(canvas,'div',undefined,'rf-launch-instance');const icon=add(instance,'div','RF','rf-instance-symbol');add(icon,'span','●','rf-instance-dot');add(instance,'strong','Your instance');add(instance,'small','MISSION CONTROL');const readiness=add(instance,'span','Checking…','rf-launch-ready');
 async function check(){
   pulse.textContent='Checking instance…';
   try{
     const data=await api('/api/instance');
     pulse.textContent='v'+data.version+' · '+(data.alerts.length?'Needs attention':'Online');
     readiness.textContent=data.mode+' · '+data.storage+' · '+data.workers+' workers';
     message.textContent=[...data.alerts,...data.providers.map(p=>p.provider+' '+p.status)].join(' · ');
   }catch{pulse.textContent='Unavailable';readiness.textContent='Check service';message.textContent='Status unavailable. Check your session and retry.'}
 }
 check();
 button(form,'Refresh diagnostics',check,'outline');
 const actions=add(page,'section',undefined,'rf-launch-actions');
 const makeAction=(icon,title,detail,dest)=>{const tile=button(actions,'',()=>goView(dest),'rf-launch-tile');add(tile,'span',icon,'rf-tile-icon');const text=add(tile,'div');add(text,'strong',title);add(text,'small',detail);add(tile,'span','→','rf-tile-arrow');};
 makeAction('◉','Instance console','Monitor workers, runs and health.','ops');
 makeAction('⌘','Connections','Configure Gmail, Slack and Sheets.','connections');
 add(page,'footer','RelayForge 1.3 · Private local workspace · Approval-gated external writes','rf-launch-footer');
}
async function render(){graphObserver?.disconnect();content.replaceChildren();document.body.classList.toggle('rf-home-mode',view==='home');document.body.classList.toggle('rf-roster-mode',view==='agents');document.querySelectorAll('nav button').forEach(b=>{const active=b.dataset.view===view;b.classList.toggle('on',active);if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});const label={ops:'Operations',admin:'Administration',settings:'Settings',connections:'Connections',home:'Workspace launcher',builder:'Mission control',monitor:'Live monitor',studio:'Workflow studio',runs:'Execution history',agents:'Agent roster',agentbuilder:'Agent Builder',mail:'Mail operations',mcp:'MCP registry',bench:'Intelligence lab',improve:'Improvement lab',architecture:'Architecture'}[view];const vh=$('view-title');if(vh)vh.textContent=label||'Workspace';if(view==='home')launchHome();else if(['ops','admin','settings','connections'].includes(view))await platform(content,view,principal,api,goView);else if(view==='monitor')mountMonitor(content);else if(view==='builder')await mountDag(content);else if(view==='studio')studio();else if(view==='runs'){title('Execution history','Inspect durable checkpoints and the evidence behind each decision.');history(content);}else if(view==='agents')await agents();else if(view==='agentbuilder')await mountAgentBuilder(content,api,principal);else if(view==='mail')await mailOps();else if(view==='mcp')mcps();else if(view==='bench')await bench();else if(view==='improve')await improve();else architecture()}
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>{goView(b.dataset.view).catch(e=>$('error').textContent=e.message)});session(content,api).then(user=>{if(user){principal=user;return refresh()}}).catch(e=>$('error').textContent=e.message);setInterval(async()=>{if(!principal||(view!=='runs'&&view!=='studio'))return;const old=JSON.stringify(state.runs);try{await refresh(false);if(old!==JSON.stringify(state.runs)&&!dirty&&view==='runs')render()}catch{}},700);
