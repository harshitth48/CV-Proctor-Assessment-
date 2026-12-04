export interface ServerQuestion {
  id: number;
  topic: string;
  marks: number;
  prompt: string;
  options: string[];
  correctIndex: number;
}

export const ASSESSMENT_TITLE = 'PBL Assessment – Computer Vision & Proctoring Systems';
export const ASSESSMENT_DURATION_SECONDS = 15 * 60; // 15 minutes

export const QUESTION_BANK: ServerQuestion[] = [
  {
    id: 1,
    topic: 'Object Detection',
    marks: 1,
    prompt: 'In real-time YOLO object detection pipelines, what does Non-Maximum Suppression (NMS) primarily accomplish?',
    options: [
      'Normalizes pixel brightness before convolutional layers',
      'Eliminates redundant overlapping bounding boxes for the same detected object',
      'Converts BGR camera frames into grayscale intensity maps',
      'Interpolates missing landmarks during rapid camera motion',
    ],
    correctIndex: 1,
  },
  {
    id: 2,
    topic: 'Facial Landmarks',
    marks: 1,
    prompt: 'Which facial geometric cue is commonly used with MediaPipe Face Landmarker to estimate horizontal head yaw?',
    options: [
      'The horizontal ratio of the nose tip relative to the left and right cheek boundaries',
      'The RGB color histogram of the forehead region',
      'The frame-to-frame difference in total image file size',
      'The Euclidean distance between the left and right wrists',
    ],
    correctIndex: 0,
  },
  {
    id: 3,
    topic: 'Eye Gaze Tracking',
    marks: 1,
    prompt: 'Why is exponential moving average (EMA) smoothing applied to normalized iris gaze coordinates across consecutive frames?',
    options: [
      'To increase camera hardware resolution beyond sensor limits',
      'To reduce high-frequency landmark jitter and prevent false looking-away triggers',
      'To compress JPEG frames before disk storage',
      'To disable detection cooldown timers during exam pauses',
    ],
    correctIndex: 1,
  },
  {
    id: 4,
    topic: 'Pose Estimation',
    marks: 1,
    prompt: 'When computing shoulder tilt angle for posture leaning detection from pose landmarks, which keypoints are evaluated?',
    options: [
      'Nose tip and chin landmark coordinates',
      'Left and right shoulder landmark (x, y) coordinates',
      'Index fingertip and thumb tip distances',
      'Outer eye corners and iris center offsets',
    ],
    correctIndex: 1,
  },
  {
    id: 5,
    topic: 'Color Spaces',
    marks: 1,
    prompt: 'OpenCV captures and decodes video frames in BGR channel order by default. Which conversion is required before passing an image to MediaPipe SRGB Image?',
    options: [
      'cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)',
      'cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)',
      'cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)',
      'cv2.cvtColor(frame, cv2.COLOR_RGB2YUV)',
    ],
    correctIndex: 2,
  },
  {
    id: 6,
    topic: 'Event Policy Design',
    marks: 1,
    prompt: 'In an automated proctoring evidence manager, what is the purpose of combining a minimum duration threshold with a capture cooldown?',
    options: [
      'To record transient 1-frame glitches repeatedly every millisecond',
      'To confirm sustained behavioral anomalies while preventing duplicate evidence flooding',
      'To bypass webcam permission checks in modern web browsers',
      'To delete prior CSV audit records after each frame',
    ],
    correctIndex: 1,
  },
  {
    id: 7,
    topic: 'Hand-Object Interaction',
    marks: 1,
    prompt: 'How can a CV pipeline distinguish stationary desk items from active contraband handling?',
    options: [
      'By checking proximity and temporal stability between detected hand landmarks and object bounding boxes',
      'By ignoring all bounding boxes below 95% confidence',
      'By running audio Fast Fourier Transforms on microphone input',
      'By mirroring the video canvas horizontally before YOLO inference',
    ],
    correctIndex: 0,
  },
  {
    id: 8,
    topic: 'Browser WebRTC',
    marks: 1,
    prompt: 'Which browser Web API allows a web assessment portal to request live webcam access directly from the candidate device?',
    options: [
      'window.localStorage.getCamera()',
      'navigator.mediaDevices.getUserMedia()',
      'document.querySelector("webcam").record()',
      'window.performance.captureStream()',
    ],
    correctIndex: 1,
  },
  {
    id: 9,
    topic: 'Audio Signal Processing',
    marks: 1,
    prompt: 'In Voice Activity Detection (VAD), why is spectral energy analyzed specifically across the 250 Hz – 3400 Hz band?',
    options: [
      'It isolates the core human speech frequency band while filtering low-frequency hum and high-frequency hiss',
      'It matches the refresh rate of standard 60 Hz LCD monitors',
      'It converts stereo audio channels into JPEG thumbnails',
      'It measures webcam frame latency in milliseconds',
    ],
    correctIndex: 0,
  },
  {
    id: 10,
    topic: 'Audit & Integrity',
    marks: 1,
    prompt: 'Why should automated CV proctoring flags be presented as assistive observations alongside timestamped evidence for a human proctor?',
    options: [
      'Because computer vision predictions are probabilistic and require human verification for fair academic review',
      'Because browsers cannot store timestamps in ISO 8601 format',
      'Because CSV files cannot hold more than ten rows per session',
      'Because webcam streams do not support color channels',
    ],
    correctIndex: 0,
  },
];
