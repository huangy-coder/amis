import {render} from '@testing-library/react';
import {render as amisRender} from '../../src';
import {makeEnv} from '../helper';

test('Renderer:video', () => {
  const {container} = render(
    amisRender(
      {
        type: 'video',
        src: '${url}'
      },
      {
        data: {
          url: 'https://example.com/video.mp4'
        }
      },
      makeEnv({})
    )
  );

  expect(container.querySelector('video')).toHaveAttribute(
    'src',
    'https://example.com/video.mp4'
  );
  expect(container).toMatchSnapshot();
});
