import { courses, type Course } from '@pixelhub/shared';
import { courseMap } from './courseArt';

export function showCourseChoices(container: HTMLElement, current: Course, choose: (course: Course) => void): void {
  const cards = courses.map((course) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.dataset.course = course.id;
    card.append(courseMap(course), course.name);
    if (course === current) card.setAttribute('aria-current', 'location');
    card.onclick = () => choose(course);
    return card;
  });
  container.replaceChildren(...cards);
  cards[courses.indexOf(current)].focus({ preventScroll: true });
}

/** Native buttons retain Tab, Enter and Space. Arrows also move between choices. */
export function navigateChoices(event: KeyboardEvent): void {
  const group = event.currentTarget;
  if (!(group instanceof HTMLElement) || !(event.target instanceof HTMLButtonElement) ||
      event.altKey || event.ctrlKey || event.metaKey) return;
  const buttons = [...group.querySelectorAll('button')];
  const index = buttons.indexOf(event.target);
  let next: number;
  switch (event.key) {
    case 'ArrowLeft': next = (index + buttons.length - 1) % buttons.length; break;
    case 'ArrowRight': next = (index + 1) % buttons.length; break;
    case 'Home': next = 0; break;
    case 'End': next = buttons.length - 1; break;
    default: return;
  }
  event.preventDefault();
  buttons[next].focus();
}
