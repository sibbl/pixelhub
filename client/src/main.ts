import { setupJoinScreen } from './ui/joinScreen';
import { unlockKartAudio } from './kart/kartAudio';

setupJoinScreen({
  onJoin: async (name) => {
    unlockKartAudio();
    const { enterOffice } = await import('./office');
    await enterOffice(name);
  },
});
