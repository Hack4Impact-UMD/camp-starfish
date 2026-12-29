import { notifications } from '@mantine/notifications';
import { MdCheckCircle, MdError } from 'react-icons/md';

const success = (message: React.ReactNode, title = 'Success') => {
  return notifications.show({
    title,
    message,
    variant: 'success',
    icon: <MdCheckCircle size={100} className="text-success" />,
  });
};

const error = (message: React.ReactNode, title = 'Error') => {
  return notifications.show({
    title,
    message,
    variant: 'error',
    icon: <MdError size={100} className="text-error" />,
  });
};

// The same object every time, so it and its functions are safe to use as hook dependencies
const notificationFunctions = { success, error };

export default function useNotifications() {
  return notificationFunctions;
};
