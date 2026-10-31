// chrome slows timers in background tabs to one a minute, workers keep their pace
self.setInterval(() => self.postMessage(0), 1000);
