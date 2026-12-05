statsTrack('visit');
if (matchMedia('(display-mode: standalone)').matches || navigator.standalone === true) statsTrack('installed');
gameEvents.on('vehicle:enter', () => statsTrack('car_entered'));
