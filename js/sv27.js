// Brillo que sigue al mouse en las tarjetas de "Qué incluye"
(function(){if(window.matchMedia('(hover: none)').matches)return;document.querySelectorAll('.sv-inc>div').forEach(function(c){c.addEventListener('pointermove',function(e){var r=c.getBoundingClientRect();c.style.setProperty('--mx',(e.clientX-r.left)+'px');c.style.setProperty('--my',(e.clientY-r.top)+'px')})})})();
